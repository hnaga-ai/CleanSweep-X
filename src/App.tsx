import { useCallback, useEffect, useState } from "react";
import { createInitialMacState } from "./data/macSnapshot";
import type {
  AiEngine,
  AiExplanation,
  AiRecommendationPlan,
  ChatMessage,
  HermesStatus,
  JunkCategory,
  MacSystemState,
  ModuleId,
  StorageNode,
} from "./types/system";
import {
  buildMacSnapshotSummary,
  computeNodeBytes,
  formatBytes,
} from "./utils/format";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { SmartScanView } from "./components/SmartScanView";
import { SpaceLensView } from "./components/SpaceLensView";
import { FileFinderView } from "./components/FileFinderView";
import { UninstallerView } from "./components/UninstallerView";
import { PrivacyView } from "./components/PrivacyView";
import { AiAdvisorDrawer } from "./components/AiAdvisorDrawer";
import { ToastBanner } from "./components/ToastBanner";

const STORAGE_KEY = "cleansweep_x_state_v1";

function loadInitialState(): MacSystemState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MacSystemState;
      if (parsed && parsed.spaceLensRoot && Array.isArray(parsed.junkItems)) {
        return {
          ...parsed,
          scanStatus: parsed.scanStatus === "scanning" ? "idle" : parsed.scanStatus,
        };
      }
    }
  } catch {
    // Fallback to clean snapshot
  }
  return createInitialMacState();
}

function toggleNodeSelected(node: StorageNode, targetId: string): StorageNode {
  if (node.id === targetId && !node.protectedSystem) {
    return { ...node, selected: !node.selected };
  }
  if (!node.children) return node;
  return {
    ...node,
    children: node.children.map((c) => toggleNodeSelected(c, targetId)),
  };
}

function cleanSelectedTreeNodes(node: StorageNode): {
  node: StorageNode;
  reclaimed: number;
} {
  if (node.cleaned) return { node, reclaimed: 0 };
  if (node.selected && !node.protectedSystem) {
    const bytes = computeNodeBytes(node);
    return {
      node: { ...node, cleaned: true, selected: false },
      reclaimed: bytes,
    };
  }
  if (!node.children) return { node, reclaimed: 0 };

  let totalReclaimed = 0;
  const nextChildren = node.children.map((child) => {
    const res = cleanSelectedTreeNodes(child);
    totalReclaimed += res.reclaimed;
    return res.node;
  });

  return {
    node: { ...node, children: nextChildren },
    reclaimed: totalReclaimed,
  };
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function App() {
  const [macState, setMacState] = useState<MacSystemState>(loadInitialState);
  const [activeModule, setActiveModule] = useState<ModuleId>("smart-scan");
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [activeEngine, setActiveEngine] = useState<AiEngine>("gemini");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const [hermesStatus, setHermesStatus] = useState<HermesStatus>({
    configured: false,
    reachable: false,
    hostLabel: null,
    models: [],
  });

  const [explainedItem, setExplainedItem] = useState<{
    name: string;
    path: string;
    sizeLabel: string;
    loading: boolean;
    result?: AiExplanation;
    error?: string;
  } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(macState));
    } catch {
      // Ignore storage quota errors
    }
  }, [macState]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refreshHermesStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/hermes/status");
      if (res.ok) {
        const data = (await res.json()) as HermesStatus;
        setHermesStatus(data);
      }
    } catch {
      setHermesStatus({
        configured: false,
        reachable: false,
        hostLabel: null,
        models: [],
        message: "Unable to query backend Hermes status endpoint.",
      });
    }
  }, []);

  useEffect(() => {
    refreshHermesStatus();
  }, [refreshHermesStatus]);

  // Smart Scan Handlers
  const handleStartScan = useCallback(() => {
    setMacState((prev) => ({ ...prev, scanStatus: "scanning" }));
  }, []);

  const handleCompleteScan = useCallback(() => {
    setMacState((prev) => ({
      ...prev,
      scanStatus: "review",
      lastScanTimestamp: new Date().toISOString(),
    }));
  }, []);

  const handleToggleJunkItem = useCallback((id: string) => {
    setMacState((prev) => ({
      ...prev,
      junkItems: prev.junkItems.map((item) =>
        item.id === id ? { ...item, selected: !item.selected } : item,
      ),
    }));
  }, []);

  const handleToggleCategorySelect = useCallback(
    (category: JunkCategory | "all", select: boolean) => {
      setMacState((prev) => ({
        ...prev,
        junkItems: prev.junkItems.map((item) => {
          if (item.cleaned) return item;
          if (category === "all" || item.category === category) {
            return { ...item, selected: select };
          }
          return item;
        }),
      }));
    },
    [],
  );

  const handleCleanSelectedJunk = useCallback(() => {
    let freed = 0;
    let count = 0;
    setMacState((prev) => {
      const nextJunk = prev.junkItems.map((item) => {
        if (!item.cleaned && item.selected) {
          freed += item.sizeBytes;
          count += 1;
          return { ...item, cleaned: true, selected: false };
        }
        return item;
      });
      const anyLeft = nextJunk.some((i) => !i.cleaned);
      return {
        ...prev,
        junkItems: nextJunk,
        reclaimedBytes: prev.reclaimedBytes + freed,
        scanStatus: anyLeft ? "review" : "cleaned",
      };
    });
    if (count > 0) {
      showToast(`Cleaned ${count} junk categories (${formatBytes(freed)} reclaimed)`);
    }
  }, [showToast]);

  // Space Lens Handlers
  const handleToggleSpaceNode = useCallback((id: string) => {
    setMacState((prev) => ({
      ...prev,
      spaceLensRoot: toggleNodeSelected(prev.spaceLensRoot, id),
    }));
  }, []);

  const handleRemoveSelectedNodes = useCallback(() => {
    let reclaimedNow = 0;
    setMacState((prev) => {
      const res = cleanSelectedTreeNodes(prev.spaceLensRoot);
      reclaimedNow = res.reclaimed;
      return {
        ...prev,
        spaceLensRoot: res.node,
        reclaimedBytes: prev.reclaimedBytes + res.reclaimed,
      };
    });
    if (reclaimedNow > 0) {
      showToast(`Removed selected folders (${formatBytes(reclaimedNow)} freed)`);
    }
  }, [showToast]);

  // File Finder Handlers
  const handleToggleFinderFile = useCallback((id: string) => {
    setMacState((prev) => ({
      ...prev,
      finderFiles: prev.finderFiles.map((f) =>
        f.id === id ? { ...f, selected: !f.selected } : f,
      ),
    }));
  }, []);

  const handleSmartSelectDuplicates = useCallback(() => {
    let selectedCount = 0;
    setMacState((prev) => ({
      ...prev,
      finderFiles: prev.finderFiles.map((f) => {
        if (!f.cleaned && f.checksumGroupId && !f.isPrimaryCopy) {
          selectedCount += 1;
          return { ...f, selected: true };
        }
        return f;
      }),
    }));
    showToast(`Smart-selected ${selectedCount} redundant duplicate copies`);
  }, [showToast]);

  const handleRemoveSelectedFiles = useCallback(() => {
    let freed = 0;
    let count = 0;
    setMacState((prev) => ({
      ...prev,
      finderFiles: prev.finderFiles.map((f) => {
        if (!f.cleaned && f.selected) {
          freed += f.sizeBytes;
          count += 1;
          return { ...f, cleaned: true, selected: false };
        }
        return f;
      }),
      reclaimedBytes: prev.reclaimedBytes + freed,
    }));
    if (count > 0) {
      showToast(`Removed ${count} file${count > 1 ? "s" : ""} (${formatBytes(freed)} freed)`);
    }
  }, [showToast]);

  // Uninstaller & Startup Handlers
  const handleToggleAppComponent = useCallback((appId: string, componentId: string) => {
    setMacState((prev) => ({
      ...prev,
      installedApps: prev.installedApps.map((app) =>
        app.id === appId
          ? {
              ...app,
              components: app.components.map((c) =>
                c.id === componentId ? { ...c, selected: !c.selected } : c,
              ),
            }
          : app,
      ),
    }));
  }, []);

  const handleToggleWholeApp = useCallback((appId: string, select: boolean) => {
    setMacState((prev) => ({
      ...prev,
      installedApps: prev.installedApps.map((app) =>
        app.id === appId
          ? {
              ...app,
              components: app.components.map((c) =>
                c.cleaned ? c : { ...c, selected: select },
              ),
            }
          : app,
      ),
    }));
  }, []);

  const handleUninstallSelected = useCallback(() => {
    let freed = 0;
    let count = 0;
    setMacState((prev) => ({
      ...prev,
      installedApps: prev.installedApps.map((app) => ({
        ...app,
        components: app.components.map((c) => {
          if (!c.cleaned && c.selected) {
            freed += c.sizeBytes;
            count += 1;
            return { ...c, cleaned: true, selected: false };
          }
          return c;
        }),
      })),
      reclaimedBytes: prev.reclaimedBytes + freed,
    }));
    if (count > 0) {
      showToast(`Removed ${count} app components (${formatBytes(freed)} freed)`);
    }
  }, [showToast]);

  const handleToggleStartupAgent = useCallback((agentId: string) => {
    setMacState((prev) => ({
      ...prev,
      startupAgents: prev.startupAgents.map((a) =>
        a.id === agentId ? { ...a, enabled: !a.enabled } : a,
      ),
    }));
  }, []);

  // Privacy Handlers
  const handleTogglePrivacyItem = useCallback((sourceId: string, itemId: string) => {
    setMacState((prev) => ({
      ...prev,
      privacySources: prev.privacySources.map((src) =>
        src.id === sourceId
          ? {
              ...src,
              items: src.items.map((item) =>
                item.id === itemId ? { ...item, selected: !item.selected } : item,
              ),
            }
          : src,
      ),
    }));
  }, []);

  const handleSelectSafeCaches = useCallback(() => {
    setMacState((prev) => ({
      ...prev,
      privacySources: prev.privacySources.map((src) => ({
        ...src,
        items: src.items.map((item) =>
          item.cleaned
            ? item
            : {
                ...item,
                selected: item.label.toLowerCase().includes("cache"),
              },
        ),
      })),
    }));
    showToast("Selected browser caches only (cookies and history preserved)");
  }, [showToast]);

  const handleCleanSelectedPrivacy = useCallback(() => {
    let freed = 0;
    let count = 0;
    setMacState((prev) => ({
      ...prev,
      privacySources: prev.privacySources.map((src) => ({
        ...src,
        items: src.items.map((item) => {
          if (!item.cleaned && item.selected) {
            freed += item.sizeBytes;
            count += 1;
            return { ...item, cleaned: true, selected: false };
          }
          return item;
        }),
      })),
      reclaimedBytes: prev.reclaimedBytes + freed,
    }));
    if (count > 0) {
      showToast(`Cleared ${count} privacy trace groups (${formatBytes(freed)} freed)`);
    }
  }, [showToast]);

  // Reset Demo Snapshot
  const handleResetSnapshot = useCallback(() => {
    setMacState(createInitialMacState());
    setMessages([]);
    setExplainedItem(null);
    showToast("Restored initial Macintosh HD demo snapshot");
  }, [showToast]);

  // AI Explain Specific Item
  const handleExplainItem = useCallback(
    async (item: { name: string; path: string; sizeLabel: string; context: string }) => {
      setAiOpen(true);
      setExplainedItem({
        name: item.name,
        path: item.path,
        sizeLabel: item.sizeLabel,
        loading: true,
      });

      try {
        const res = await fetch("/api/ai/explain", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to analyze item.");
        }
        setExplainedItem({
          name: item.name,
          path: item.path,
          sizeLabel: item.sizeLabel,
          loading: false,
          result: data as AiExplanation,
        });
      } catch (err) {
        setExplainedItem({
          name: item.name,
          path: item.path,
          sizeLabel: item.sizeLabel,
          loading: false,
          error: err instanceof Error ? err.message : "Failed to explain item.",
        });
      }
    },
    [],
  );

  // Send Prompt to Gemini AI or Hermes-Agent
  const handleSendAiMessage = useCallback(
    async (prompt: string) => {
      setAiOpen(true);
      const userMsgId = `msg-u-${Date.now()}`;
      const assistantMsgId = `msg-a-${Date.now() + 1}`;
      const engineUsed = activeEngine;

      const userMsg: ChatMessage = {
        id: userMsgId,
        role: "user",
        engine: engineUsed,
        content: prompt,
        timestamp: nowTimeLabel(),
      };

      const placeholderAssistant: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        engine: engineUsed,
        content: "",
        streaming: true,
        timestamp: nowTimeLabel(),
      };

      setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
      setAiBusy(true);

      const snapshot = buildMacSnapshotSummary(macState);

      try {
        if (engineUsed === "gemini") {
          const res = await fetch("/api/ai/recommend", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt, macSnapshot: snapshot }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || "Gemini AI request failed.");
          }
          const plan = data as AiRecommendationPlan;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    streaming: false,
                    content: plan.summary,
                    plan,
                  }
                : m,
            ),
          );
        } else {
          // Hermes-Agent Server API streaming proxy
          const historyForHermes = [
            ...messages
              .filter((m) => !m.error && m.content)
              .map((m) => ({ role: m.role, content: m.content })),
            { role: "user", content: prompt },
          ];

          const res = await fetch("/api/hermes/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messages: historyForHermes,
              macSnapshot: snapshot,
              model: hermesStatus.models[0] || "hermes-agent",
            }),
          });

          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(
              (errJson as { error?: string }).error ||
                `Hermes-Agent request failed (${res.status}).`,
            );
          }

          if (!res.body) {
            throw new Error("Empty response stream from Hermes-Agent.");
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let accumulated = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data:")) continue;
              const payload = trimmed.slice(5).trim();
              if (payload === "[DONE]") continue;
              try {
                const parsed = JSON.parse(payload) as {
                  error?: string;
                  choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
                };
                if (parsed.error) {
                  throw new Error(parsed.error);
                }
                const delta =
                  parsed.choices?.[0]?.delta?.content ??
                  parsed.choices?.[0]?.message?.content ??
                  "";
                if (delta) {
                  accumulated += delta;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsgId ? { ...m, content: accumulated } : m,
                    ),
                  );
                }
              } catch (parseErr) {
                if (parseErr instanceof Error && parseErr.message !== "Unexpected end of JSON input") {
                  // Ignore non-JSON heartbeat lines
                }
              }
            }
          }

          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    streaming: false,
                    content: accumulated || "Hermes-Agent completed with an empty message.",
                  }
                : m,
            ),
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "AI request failed.";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, streaming: false, error: message }
              : m,
          ),
        );
      } finally {
        setAiBusy(false);
      }
    },
    [activeEngine, hermesStatus.models, macState, messages],
  );

  const handleApplyAiPlan = useCallback(
    (messageId: string, plan: AiRecommendationPlan) => {
      const junkSet = new Set(plan.recommendedJunkIds);
      const finderSet = new Set(plan.recommendedFinderIds);
      const startupSet = new Set(plan.recommendedStartupDisableIds);
      const privacySet = new Set(plan.recommendedPrivacyIds);

      let freed = 0;
      let actionsCount = 0;

      setMacState((prev) => {
        const nextJunk = prev.junkItems.map((i) => {
          if (!i.cleaned && junkSet.has(i.id)) {
            freed += i.sizeBytes;
            actionsCount += 1;
            return { ...i, cleaned: true, selected: false };
          }
          return i;
        });

        const nextFinder = prev.finderFiles.map((f) => {
          if (!f.cleaned && finderSet.has(f.id)) {
            freed += f.sizeBytes;
            actionsCount += 1;
            return { ...f, cleaned: true, selected: false };
          }
          return f;
        });

        const nextAgents = prev.startupAgents.map((a) => {
          if (a.enabled && startupSet.has(a.id)) {
            actionsCount += 1;
            return { ...a, enabled: false };
          }
          return a;
        });

        const nextPrivacy = prev.privacySources.map((src) => ({
          ...src,
          items: src.items.map((it) => {
            if (!it.cleaned && privacySet.has(it.id)) {
              freed += it.sizeBytes;
              actionsCount += 1;
              return { ...it, cleaned: true, selected: false };
            }
            return it;
          }),
        }));

        const anyJunkLeft = nextJunk.some((i) => !i.cleaned);

        return {
          ...prev,
          junkItems: nextJunk,
          finderFiles: nextFinder,
          startupAgents: nextAgents,
          privacySources: nextPrivacy,
          reclaimedBytes: prev.reclaimedBytes + freed,
          scanStatus:
            prev.scanStatus === "review" && !anyJunkLeft ? "cleaned" : prev.scanStatus,
        };
      });

      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, planApplied: true } : m)),
      );

      showToast(
        `Applied AI plan (${actionsCount} actions${
          freed > 0 ? ` · ${formatBytes(freed)} reclaimed` : ""
        })`,
      );
    },
    [showToast],
  );

  const handleOpenAndAskAi = useCallback(
    (prompt: string) => {
      setAiOpen(true);
      handleSendAiMessage(prompt);
    },
    [handleSendAiMessage],
  );

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#070B14] text-slate-100 relative flex">
      {/* Subtle Ambient Dark Glass Depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-40 -left-24 w-[520px] h-[520px] rounded-full bg-pink-500/[0.07] blur-[120px]" />
        <div className="absolute -bottom-40 right-10 w-[560px] h-[560px] rounded-full bg-cyan-500/[0.06] blur-[130px]" />
      </div>

      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        state={macState}
      />

      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        <TopBar
          activeModule={activeModule}
          deviceSummary={`${macState.deviceName} · ${macState.chip} · ${macState.osVersion}`}
          aiOpen={aiOpen}
          activeEngine={activeEngine}
          hermesStatus={hermesStatus}
          onToggleAi={() => setAiOpen((o) => !o)}
          onResetSnapshot={handleResetSnapshot}
        />

        <div className="flex-1 min-h-0 flex">
          <main className="flex-1 min-w-0 overflow-hidden">
            {activeModule === "smart-scan" && (
              <SmartScanView
                state={macState}
                onStartScan={handleStartScan}
                onCompleteScan={handleCompleteScan}
                onToggleJunkItem={handleToggleJunkItem}
                onToggleCategorySelect={handleToggleCategorySelect}
                onCleanSelectedJunk={handleCleanSelectedJunk}
                onAskAiReview={handleOpenAndAskAi}
                onExplainItem={handleExplainItem}
                onNavigateModule={setActiveModule}
              />
            )}

            {activeModule === "space-lens" && (
              <SpaceLensView
                state={macState}
                onToggleSelectNode={handleToggleSpaceNode}
                onRemoveSelectedNodes={handleRemoveSelectedNodes}
                onExplainItem={handleExplainItem}
              />
            )}

            {activeModule === "file-finder" && (
              <FileFinderView
                files={macState.finderFiles}
                onToggleFile={handleToggleFinderFile}
                onSmartSelectDuplicates={handleSmartSelectDuplicates}
                onRemoveSelectedFiles={handleRemoveSelectedFiles}
                onExplainItem={handleExplainItem}
              />
            )}

            {activeModule === "uninstaller" && (
              <UninstallerView
                apps={macState.installedApps}
                agents={macState.startupAgents}
                onToggleAppComponent={handleToggleAppComponent}
                onToggleWholeApp={handleToggleWholeApp}
                onUninstallSelected={handleUninstallSelected}
                onToggleStartupAgent={handleToggleStartupAgent}
                onAskAiStartupAudit={handleOpenAndAskAi}
                onExplainItem={handleExplainItem}
              />
            )}

            {activeModule === "privacy" && (
              <PrivacyView
                sources={macState.privacySources}
                onTogglePrivacyItem={handleTogglePrivacyItem}
                onSelectSafeCaches={handleSelectSafeCaches}
                onCleanSelectedPrivacy={handleCleanSelectedPrivacy}
              />
            )}
          </main>

          <AiAdvisorDrawer
            open={aiOpen}
            onClose={() => setAiOpen(false)}
            activeEngine={activeEngine}
            onChangeEngine={setActiveEngine}
            hermesStatus={hermesStatus}
            onRefreshHermes={refreshHermesStatus}
            messages={messages}
            isBusy={aiBusy}
            onSendMessage={handleSendAiMessage}
            onApplyPlan={handleApplyAiPlan}
            explainedItem={explainedItem}
            onDismissExplain={() => setExplainedItem(null)}
          />
        </div>
      </div>

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
