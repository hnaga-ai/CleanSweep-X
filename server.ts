import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type } from "@google/genai";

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Health probe
  app.get("/api/health", (_req, res) => {
    const hermesCheck = validateHermesBaseUrl(process.env.HERMES_API_URL);
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiClient()),
      hermesConfigured: hermesCheck.valid,
    });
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
          "Analyze this macOS system snapshot and user request, then return a safe, actionable cleanup recommendation JSON.",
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
        contents: `Explain this macOS item for a Mac user deciding whether to remove or disable it:\nName: ${name}\nPath: ${itemPath || "N/A"}\nSize: ${sizeLabel || "N/A"}\nContext: ${context || "macOS system cleaner"}`,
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
        "Use the user's current Mac storage snapshot below to give accurate disk cleanup guidance, safe macOS zsh commands, or tool-assisted diagnostics.",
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

      // Non-streaming JSON fallback from OpenAI-compatible server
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
