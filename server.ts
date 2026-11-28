import "dotenv/config";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type } from "@google/genai";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = "gemini-4-hydrogen";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function validateHermesBaseUrl(rawUrl: string | undefined): {
  valid: boolean;
  baseUrl?: string;
  hostLabel?: string;
  error?: string;
} {
  if (!rawUrl || !rawUrl.trim()) {
    return { valid: false, error: "HERMES_API_URL is not configured." };
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, error: "HERMES_API_URL must use http or https." };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === "169.254.169.254" ||
      hostname.startsWith("169.254.") ||
      hostname === "metadata.google.internal"
    ) {
      return { valid: false, error: "Blocked metadata host in HERMES_API_URL." };
    }
    const cleanBase = parsed.origin + parsed.pathname.replace(/\/+$/, "");
    return { valid: true, baseUrl: cleanBase, hostLabel: parsed.host };
  } catch {
    return { valid: false, error: "HERMES_API_URL is not a valid URL." };
  }
}

async function safeExecFile(bin: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync(bin, args, { timeout: 12000 });
    return stdout.trim();
  } catch {
    return "";
  }
}

async function measureDirBytesDarwin(dirPath: string): Promise<number> {
  if (!fs.existsSync(dirPath)) return 0;
  const out = await safeExecFile("du", ["-sk", dirPath]);
  const kb = parseInt(out.split(/\s+/)[0] || "0", 10);
  return Number.isFinite(kb) ? kb * 1024 : 0;
}

async function listChildSizesDarwin(
  parentDir: string,
  limit: number,
): Promise<Array<{ name: string; path: string; sizeBytes: number }>> {
  if (!fs.existsSync(parentDir)) return [];
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(parentDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const results: Array<{ name: string; path: string; sizeBytes: number }> = [];
  for (const entry of entries.slice(0, 40)) {
    const full = path.join(parentDir, entry.name);
    const bytes = await measureDirBytesDarwin(full);
    if (bytes > 0) {
      results.push({ name: entry.name, path: full, sizeBytes: bytes });
    }
  }
  return results.sort((a, b) => b.sizeBytes - a.sizeBytes).slice(0, limit);
}

function isSafeMacCleanupPath(targetPath: string): boolean {
  const home = path.resolve(os.homedir());
  const resolved = path.resolve(targetPath);

  if (
    resolved === "/" ||
    resolved === home ||
    resolved === "/Applications" ||
    resolved.startsWith("/System") ||
    resolved.startsWith("/usr") ||
    resolved.startsWith("/bin") ||
    resolved.startsWith("/sbin")
  ) {
    return false;
  }

  if (resolved.startsWith(home + path.sep)) {
    return true;
  }
  if (resolved.startsWith("/Applications/") && resolved.endsWith(".app")) {
    return true;
  }
  return false;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Environment & Health probe
  app.get("/api/system/environment", (_req, res) => {
    const hermesCheck = validateHermesBaseUrl(process.env.HERMES_API_URL);
    res.json({
      platform: process.platform,
      isNativeMac: process.platform === "darwin",
      hostname: process.platform === "darwin" ? os.hostname() : null,
      hermesConfigured: hermesCheck.valid,
    });
  });

  app.get("/api/health", (_req, res) => {
    const hermesCheck = validateHermesBaseUrl(process.env.HERMES_API_URL);
    res.json({
      ok: true,
      platform: process.platform,
      geminiConfigured: Boolean(getGeminiClient()),
      hermesConfigured: hermesCheck.valid,
    });
  });

  // Native macOS local scan (active when user runs CleanSweep X locally on their iMac)
  app.get("/api/mac/scan", async (_req, res) => {
    if (process.platform !== "darwin") {
      res.status(400).json({
        error:
          "Server is running in a cloud Linux environment, not locally on macOS. Use Browser Folder Scan, Terminal Snapshot Import, or Hermes-Agent Live Sync.",
      });
      return;
    }

    const home = os.homedir();
    const [
      deviceName,
      chip,
      osVer,
      dfOut,
      homeFolders,
      caches,
      xcodeDerivedBytes,
      trashBytes,
      downloadsTop,
      apps,
    ] = await Promise.all([
      safeExecFile("scutil", ["--get", "ComputerName"]),
      safeExecFile("sysctl", ["-n", "machdep.cpu.brand_string"]),
      safeExecFile("sw_vers", ["-productVersion"]),
      safeExecFile("df", ["-k", "/"]),
      listChildSizesDarwin(home, 10),
      listChildSizesDarwin(path.join(home, "Library", "Caches"), 12),
      measureDirBytesDarwin(path.join(home, "Library", "Developer", "Xcode", "DerivedData")),
      measureDirBytesDarwin(path.join(home, ".Trash")),
      listChildSizesDarwin(path.join(home, "Downloads"), 12),
      listChildSizesDarwin("/Applications", 15),
    ]);

    const dfParts = (dfOut.split(/\r?\n/).pop() || "").trim().split(/\s+/);
    const totalCapacityBytes = (parseInt(dfParts[1] || "0", 10) || 0) * 1024;
    const reportedUsedBytes = (parseInt(dfParts[2] || "0", 10) || 0) * 1024;

    let launchAgents: string[] = [];
    try {
      launchAgents = (
        await fs.promises.readdir(path.join(home, "Library", "LaunchAgents"))
      ).filter((f) => f.endsWith(".plist"));
    } catch {
      launchAgents = [];
    }

    res.json({
      deviceName: deviceName || os.hostname(),
      chip: chip || os.arch(),
      osVersion: osVer ? `macOS ${osVer}` : "macOS",
      username: os.userInfo().username,
      totalCapacityBytes,
      reportedUsedBytes,
      homeFolders,
      caches,
      xcodeDerivedBytes,
      trashBytes,
      downloadsTop,
      apps,
      launchAgents,
    });
  });

  // Native macOS local cleanup (only on darwin + strictly confined paths)
  app.post("/api/mac/clean", async (req, res) => {
    if (process.platform !== "darwin") {
      res.status(400).json({ error: "Direct local deletion is only available when running natively on macOS." });
      return;
    }

    const paths: unknown[] = Array.isArray(req.body?.paths) ? req.body.paths : [];
    const removed: string[] = [];
    const failed: Array<{ path: string; error: string }> = [];

    for (const p of paths) {
      if (typeof p !== "string" || !isSafeMacCleanupPath(p)) {
        failed.push({ path: String(p), error: "Path rejected by safety policy." });
        continue;
      }
      try {
        await fs.promises.rm(path.resolve(p), { recursive: true, force: true });
        removed.push(p);
      } catch (err) {
        failed.push({
          path: p,
          error: err instanceof Error ? err.message : "Failed to remove path.",
        });
      }
    }

    res.json({ removed, failed });
  });

  // Built-in Gemini AI: Smart Cleanup Recommendation & Plan
  app.post("/api/ai/recommend", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "Gemini API key is not configured. Check GEMINI_API_KEY in the Settings > Secrets panel.",
      });
      return;
    }

    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
    const macSnapshot = req.body?.macSnapshot;

    if (!prompt) {
      res.status(400).json({ error: "A prompt is required." });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [
          "Analyze this real macOS scan snapshot and user request, then return a safe, actionable cleanup recommendation JSON.",
          `User Request: ${prompt}`,
          `Current Mac Snapshot JSON:\n${JSON.stringify(macSnapshot ?? {}, null, 2)}`,
        ].join("\n\n"),
        config: {
          systemInstruction:
            "You are CleanSweep X Advisor, a concise macOS storage and performance specialist. Only recommend IDs that exist in the provided macSnapshot. Never recommend deleting active user projects or system-protected OS files unless explicitly requested. Keep summary to 2-4 clear sentences.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description:
                  "Concise plain-English explanation of what was found and why the selected items are safe or need caution.",
              },
              safetyLevel: {
                type: Type.STRING,
                description: "One of: safe, caution, critical",
              },
              recommendedJunkIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "IDs from macSnapshot.junkItems to clean.",
              },
              recommendedFinderIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "IDs from macSnapshot.finderFiles to clean.",
              },
              recommendedStartupDisableIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "IDs from macSnapshot.startupAgents to disable.",
              },
              recommendedPrivacyIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "IDs from macSnapshot.privacyItems to clear.",
              },
              shellTip: {
                type: Type.STRING,
                description:
                  "Optional safe read-only or cleanup macOS zsh command relevant to the request, or empty string.",
              },
            },
            required: [
              "summary",
              "safetyLevel",
              "recommendedJunkIds",
              "recommendedFinderIds",
              "recommendedStartupDisableIds",
              "recommendedPrivacyIds",
            ],
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to generate AI recommendation.";
      res.status(500).json({ error: message });
    }
  });

  // Built-in Gemini AI: Explain specific macOS path, app leftover, or startup agent
  app.post("/api/ai/explain", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "Gemini API key is not configured. Check GEMINI_API_KEY in the Settings > Secrets panel.",
      });
      return;
    }

    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const itemPath = typeof req.body?.path === "string" ? req.body.path.trim() : "";
    const sizeLabel = typeof req.body?.sizeLabel === "string" ? req.body.sizeLabel.trim() : "";
    const context = typeof req.body?.context === "string" ? req.body.context.trim() : "";

    if (!name) {
      res.status(400).json({ error: "Target item name is required." });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Explain this macOS item for an iMac user deciding whether to remove or disable it:\nName: ${name}\nPath: ${itemPath || "N/A"}\nSize: ${sizeLabel || "N/A"}\nContext: ${context || "macOS system cleaner"}`,
        config: {
          systemInstruction:
            "Provide a factual, concise explanation of what this macOS file, folder, or launch agent does and whether deleting or disabling it is safe. Keep purpose and impact under 2 sentences each.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              purpose: { type: Type.STRING },
              safetyVerdict: {
                type: Type.STRING,
                description:
                  "One of: Safe to Remove, Review Before Deleting, Keep System Critical",
              },
              impact: { type: Type.STRING },
            },
            required: ["purpose", "safetyVerdict", "impact"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to explain item.";
      res.status(500).json({ error: message });
    }
  });

  // Hermes-Agent Server API: Connection & Models Status
  app.get("/api/hermes/status", async (_req, res) => {
    const check = validateHermesBaseUrl(process.env.HERMES_API_URL);
    if (!check.valid || !check.baseUrl) {
      res.json({
        configured: false,
        reachable: false,
        hostLabel: null,
        models: [],
        message: check.error,
      });
      return;
    }

    const headers: Record<string, string> = {};
    const hermesKey = process.env.HERMES_API_KEY?.trim();
    if (hermesKey) {
      headers.Authorization = `Bearer ${hermesKey}`;
    }

    try {
      const upstream = await fetch(`${check.baseUrl}/v1/models`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(4500),
      });

      if (!upstream.ok) {
        res.json({
          configured: true,
          reachable: false,
          hostLabel: check.hostLabel ?? null,
          models: [],
          message: `Hermes gateway responded with HTTP ${upstream.status}.`,
        });
        return;
      }

      const payload = (await upstream.json().catch(() => ({}))) as {
        data?: Array<{ id?: string }>;
      };
      const models = Array.isArray(payload.data)
        ? payload.data.map((m) => m.id).filter((id): id is string => Boolean(id))
        : ["hermes-agent"];

      res.json({
        configured: true,
        reachable: true,
        hostLabel: check.hostLabel ?? null,
        models: models.length > 0 ? models : ["hermes-agent"],
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Connection timed out.";
      res.json({
        configured: true,
        reachable: false,
        hostLabel: check.hostLabel ?? null,
        models: [],
        message: `Could not reach Hermes gateway: ${message}`,
      });
    }
  });

  // Hermes-Agent Server API: Live iMac Scan via connected Hermes-Agent on user's iMac
  app.post("/api/hermes/scan-mac", async (_req, res) => {
    const check = validateHermesBaseUrl(process.env.HERMES_API_URL);
    if (!check.valid || !check.baseUrl) {
      res.status(503).json({
        error:
          "Hermes-Agent server is not configured. Add HERMES_API_URL and HERMES_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const hermesKey = process.env.HERMES_API_KEY?.trim();
    if (hermesKey) {
      headers.Authorization = `Bearer ${hermesKey}`;
    }

    const inspectPrompt = [
      "Run read-only macOS inspection commands on this Mac right now and return ONLY valid raw JSON (no markdown fences) matching this exact structure:",
      "{",
      '  "deviceName": string,',
      '  "chip": string,',
      '  "osVersion": string,',
      '  "username": string,',
      '  "totalCapacityBytes": number,',
      '  "reportedUsedBytes": number,',
      '  "homeFolders": [{"name": string, "path": string, "sizeBytes": number}],',
      '  "caches": [{"name": string, "path": string, "sizeBytes": number}],',
      '  "xcodeDerivedBytes": number,',
      '  "trashBytes": number,',
      '  "downloadsTop": [{"name": string, "path": string, "sizeBytes": number}],',
      '  "apps": [{"name": string, "path": string, "sizeBytes": number}],',
      '  "launchAgents": [string]',
      "}",
      "Do NOT fabricate any numbers or paths; run scutil, sysctl, sw_vers, df -k /, du -sk, and ls.",
    ].join("\n");

    try {
      const upstream = await fetch(`${check.baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: process.env.HERMES_MODEL?.trim() || "hermes-agent",
          messages: [
            {
              role: "system",
              content:
                "You are Hermes-Agent running on the user's Mac. Execute read-only inspection tools and respond strictly with raw JSON.",
            },
            { role: "user", content: inspectPrompt },
          ],
          stream: false,
        }),
        signal: AbortSignal.timeout(45000),
      });

      if (!upstream.ok) {
        const txt = await upstream.text().catch(() => "");
        res.status(upstream.status).json({
          error: `Hermes-Agent scan failed (${upstream.status}): ${txt.slice(0, 200)}`,
        });
        return;
      }

      const json = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = (json.choices?.[0]?.message?.content ?? "").trim();
      const cleaned = content.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(cleaned);
      res.json(parsed);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to parse live Mac snapshot from Hermes-Agent.";
      res.status(502).json({ error: message });
    }
  });

  // Hermes-Agent Server API: Streaming /v1/chat/completions proxy
  app.post("/api/hermes/chat", async (req, res) => {
    const check = validateHermesBaseUrl(process.env.HERMES_API_URL);
    if (!check.valid || !check.baseUrl) {
      res.status(503).json({
        error:
          "Hermes-Agent server is not configured. Add HERMES_API_URL and HERMES_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const rawMessages: unknown[] = Array.isArray(req.body?.messages)
      ? req.body.messages
      : [];
    const macSnapshot = req.body?.macSnapshot;
    const requestedModel =
      typeof req.body?.model === "string" && req.body.model.trim()
        ? req.body.model.trim()
        : process.env.HERMES_MODEL?.trim() || "hermes-agent";

    const cleanMessages = rawMessages
      .filter(
        (m: unknown): m is { role: string; content: string } =>
          typeof m === "object" &&
          m !== null &&
          typeof (m as { role?: unknown }).role === "string" &&
          typeof (m as { content?: unknown }).content === "string",
      )
      .slice(-16)
      .map((m: { role: string; content: string }) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      }));

    if (cleanMessages.length === 0) {
      res.status(400).json({ error: "At least one message is required." });
      return;
    }

    const systemMessage = {
      role: "system",
      content: [
        "You are Hermes-Agent connected to the CleanSweep X macOS Optimization Console.",
        "Use the user's real Mac scan snapshot below to give accurate disk cleanup guidance, safe macOS zsh commands, or tool-assisted diagnostics.",
        `Mac Snapshot Summary:\n${JSON.stringify(macSnapshot ?? {}, null, 2)}`,
      ].join("\n\n"),
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const hermesKey = process.env.HERMES_API_KEY?.trim();
    if (hermesKey) {
      headers.Authorization = `Bearer ${hermesKey}`;
    }

    try {
      const upstream = await fetch(`${check.baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: requestedModel,
          messages: [systemMessage, ...cleanMessages],
          stream: true,
        }),
        signal: AbortSignal.timeout(45000),
      });

      if (!upstream.ok) {
        const errBody = await upstream.text().catch(() => "");
        res.status(upstream.status).json({
          error: `Hermes-Agent gateway error (${upstream.status}): ${errBody.slice(0, 280) || upstream.statusText}`,
        });
        return;
      }

      const contentType = upstream.headers.get("content-type") || "";
      if (contentType.includes("text/event-stream") && upstream.body) {
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");

        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(decoder.decode(value, { stream: true }));
          }
        } finally {
          res.end();
        }
        return;
      }

      const json = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = json.choices?.[0]?.message?.content ?? "";
      res.setHeader("Content-Type", "text/event-stream");
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to communicate with Hermes-Agent.";
      if (!res.headersSent) {
        res.status(502).json({ error: message });
      } else {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      }
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`CleanSweep X server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
