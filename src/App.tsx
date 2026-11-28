import { useCallback, useEffect, useState } from "react";
import type {
  AiEngine,
  AiExplanation,
  AiRecommendationPlan,
  ChatMessage,
  EnvironmentInfo,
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
import { createPreviewSampleState } from "./data/previewSampleState";
import {
  buildMacStateFromSnapshotJson,
  createEmptyMacState,
  deleteBrowserHandles,
  generateRealCleanupScript,
  hasBrowserHandle,
  scanRealFolderFromFileList,
  scanRealFolderWithPicker,
  type RawMacSnapshotJson,
} from "./utils/localFolderScanner";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { ConnectMacView } from "./components/ConnectMacView";
import { CleanupScriptModal } from "./components/CleanupScriptModal";
import { SmartScanView } from "./components/SmartScanView";
import { SpaceLensView } from "./components/SpaceLensView";
import { FileFinderView } from "./components/FileFinderView";
import { UninstallerView } from "./components/UninstallerView";
import { PrivacyView } from "./components/PrivacyView";
import { AiAdvisorDrawer } from "./components/AiAdvisorDrawer";
import { ToastBanner } from "./components/ToastBanner";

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

function collectSelectedTreeNodes(
  node: StorageNode,
  out: Array<{ id: string; path: string; bytes: number }> = [],
): Array<{ id: string; path: string; bytes: number }> {
  if (node.cleaned) return out;
  if (node.selected && !node.protectedSystem) {
    out.push({ id: node.id, path: node.path, bytes: computeNodeBytes(node) });
    return out;
  }
  if (node.children) {
    for (const c of node.children) {
      collectSelectedTreeNodes(c, out);
    }
  }
  return out;
}

function markTreeIdsCleaned(
  node: StorageNode,
  cleanedIds: Set<string>,
): { node: StorageNode; reclaimed: number } {
  if (node.cleaned) return { node, reclaimed: 0 };
  if (cleanedIds.has(node.id) && !node.protectedSystem) {
    return {
      node: { ...node, cleaned: true, selected: false },
      reclaimed: computeNodeBytes(node),
    };
  }
  if (!node.children) return { node, reclaimed: 0 };
  let total = 0;
  const children = node.children.map((c) => {
    const res = markTreeIdsCleaned(c, cleanedIds);
    total += res.reclaimed;
    return res.node;
  });
  return { node: { ...node, children }, reclaimed: total };
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

interface PendingCleanupModal {
  title: string;
  summary: string;
  scriptText: string;
  applyCleanup: () => void;
}

export default function App() {
  const [macState, setMacState] = useState<MacSystemState>(createPreviewSampleState);
  const [activeModule, setActiveModule] = useState<ModuleId>("smart-scan");
  const [showConnectView, setShowConnectView] = useState<boolean>(false);
  const [scanBusy, setScanBusy] = useState<boolean>(false);
  const [scanLabel, setScanLabel] = useState<string>("");
  const [scanError, setScanError] = useState<string | null>(null);

  const [envInfo, setEnvInfo] = useState<EnvironmentInfo>({
    platform: "linux",
    isNativeMac: false,
    hostname: null,
    hermesConfigured: false,
  });

  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [activeEngine, setActiveEngine] = useState<AiEngine>("gemini");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingScriptModal, setPendingScriptModal] = useState<PendingCleanupModal | null>(null);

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

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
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

  const handleScanNativeMac = useCallback(async () => {
    setScanBusy(true);
    setScanError(null);
    setScanLabel("Inspecting local macOS hardware, caches, apps, and LaunchAgents...");
    try {
      const res = await fetch("/api/mac/scan");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Native macOS scan failed.");
      }
      const nextState = buildMacStateFromSnapshotJson(data as RawMacSnapshotJson, "native-mac");
      setMacState(nextState);
      setShowConnectView(false);
      setActiveModule("smart-scan");
      showToast(`Connected to real Mac: ${nextState.deviceName}`);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Failed to scan local Mac.");
    } finally {
      setScanBusy(false);
      setScanLabel("");
    }
  }, [showToast]);

  useEffect(() => {
    refreshHermesStatus();
    fetch("/api/system/environment")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: EnvironmentInfo | null) => {
        if (data) {
          setEnvInfo(data);
          if (data.isNativeMac) {
            setMacState(createEmptyMacState());
            setShowConnectView(true);
            handleScanNativeMac();
          }
        }
      })
      .catch(() => {
        // Keep preview sample in cloud browser environment
      });
  }, [refreshHermesStatus, handleScanNativeMac]);

  // Connection Handlers
  const handleScanBrowserPicker = useCallback(async () => {
    setScanBusy(true);
    setScanError(null);
    setScanLabel("Waiting for folder selection...");
    try {
      const nextState = await scanRealFolderWithPicker((count, p) => {
        setScanLabel(`Scanned ${count.toLocaleString()} real files (${p})...`);
      });
      setMacState(nextState);
      setShowConnectView(false);
      setActiveModule("space-lens");
      showToast(`Scanned real folder: ${nextState.spaceLensRoot.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Folder scan failed.";
      if (msg.toLowerCase().includes("sub frame") || msg.toLowerCase().includes("security") || msg.toLowerCase().includes("cross origin")) {
        setScanError(
          "Your browser blocked direct folder picker inside the preview iframe. Click 'Safari / Fallback Picker' right next to it, or open the app URL in a standalone browser tab.",
        );
      } else {
        setScanError(msg);
      }
    } finally {
      setScanBusy(false);
      setScanLabel("");
    }
  }, [showToast]);

  const handleScanFileList = useCallback(
    async (files: FileList) => {
      setScanBusy(true);
      setScanError(null);
      setScanLabel(`Analyzing ${files.length.toLocaleString()} real files & computing duplicate hashes...`);
      try {
        const nextState = await scanRealFolderFromFileList(files);
        setMacState(nextState);
        setShowConnectView(false);
        setActiveModule("space-lens");
        showToast(`Loaded ${files.length.toLocaleString()} real files from ${nextState.spaceLensRoot.name}`);
      } catch (err) {
        setScanError(err instanceof Error ? err.message : "Failed to read selected folder.");
      } finally {
        setScanBusy(false);
        setScanLabel("");
      }
    },
    [showToast],
  );

  const handleImportSnapshotJson = useCallback(
    (raw: RawMacSnapshotJson) => {
      const nextState = buildMacStateFromSnapshotJson(raw, "mac-snapshot");
      setMacState(nextState);
      setShowConnectView(false);
      setActiveModule("smart-scan");
      showToast(`Loaded real iMac data for ${nextState.deviceName} (${nextState.username})`);
    },
    [showToast],
  );

  const handleScanViaHermes = useCallback(async () => {
    setScanBusy(true);
    setScanError(null);
    setScanLabel("Asking Hermes-Agent to inspect your iMac disk, caches, and apps...");
    try {
      const res = await fetch("/api/hermes/scan-mac", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Hermes-Agent Mac scan failed.");
      }
      const nextState = buildMacStateFromSnapshotJson(data as RawMacSnapshotJson, "hermes-live");
      setMacState(nextState);
      setShowConnectView(false);
      setActiveModule("smart-scan");
      showToast(`Synced live iMac via Hermes-Agent (${nextState.deviceName})`);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Failed to sync via Hermes-Agent.");
    } finally {
      setScanBusy(false);
      setScanLabel("");
    }
  }, [showToast]);

  // Unified Real Cleanup Executor (Native Mac -> Browser FileSystem -> Terminal Script / Hermes)
  const executeRealCleanup = useCallback(
    async (opts: {
      title: string;
      ids: string[];
      paths: string[];
      bytesEstimate: number;
      applyLocalState: (succeededIds?: Set<string>) => void;
    }) => {
      const { title, ids, paths, bytesEstimate, applyLocalState } = opts;

      // 0. Cloud preview sample simulation
      if (macState.sourceMode === "demo") {
        applyLocalState();
        showToast(
          `Preview cleaned ${ids.length} sample item${ids.length > 1 ? "s" : ""} (~${formatBytes(bytesEstimate)})`,
        );
        return;
      }

      // 1. Native macOS local execution
      if (macState.sourceMode === "native-mac") {
        try {
          const res = await fetch("/api/mac/clean", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ paths }),
          });
          const data = (await res.json()) as {
            removed: string[];
            failed: Array<{ path: string; error: string }>;
          };
          if (!res.ok) {
            throw new Error((data as unknown as { error?: string }).error || "Native cleanup failed.");
          }
          const removedSet = new Set(data.removed);
          const succeededIds = new Set(
            ids.filter((_, idx) => removedSet.has(paths[idx])),
          );
          applyLocalState(succeededIds);
          showToast(
            `Removed ${data.removed.length} items from iMac (${formatBytes(bytesEstimate)} freed)`,
          );
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Cleanup failed.");
        }
        return;
      }

      // 2. Real Browser FileSystem deletion (when handles exist from showDirectoryPicker)
      if (
        macState.sourceMode === "browser-folder" &&
        ids.length > 0 &&
        ids.every((id) => hasBrowserHandle(id))
      ) {
        const res = await deleteBrowserHandles(ids);
        if (res.deletedIds.length > 0) {
          applyLocalState(new Set(res.deletedIds));
          showToast(
            `Deleted ${res.deletedIds.length} real file${res.deletedIds.length > 1 ? "s" : ""} from disk`,
          );
        } else {
          showToast(res.failed[0]?.error || "Could not delete selected files.");
        }
        return;
      }

      // 3. Real Terminal Script / Hermes-Agent execution for mac-snapshot, hermes-live, or read-only folder picker
      const scriptText = generateRealCleanupScript(paths, []);
      setPendingScriptModal({
        title,
        summary: `Prepared real zsh cleanup commands for ${paths.length} selected path${
          paths.length > 1 ? "s" : ""
        } (~${formatBytes(bytesEstimate)}). Run this script in your iMac Terminal or send it to your connected Hermes-Agent.`,
        scriptText,
        applyCleanup: () => {
          applyLocalState();
          setPendingScriptModal(null);
          showToast(`Marked ${paths.length} items cleaned (~${formatBytes(bytesEstimate)})`);
        },
      });
    },
    [macState.sourceMode, showToast],
  );

  // Smart Scan Handlers
  const handleStartScan = useCallback(() => {
    if (macState.sourceMode === "unconnected") {
      setShowConnectView(true);
      return;
    }
    if (macState.sourceMode === "native-mac") {
      handleScanNativeMac();
      return;
    }
    setMacState((prev) => ({ ...prev, scanStatus: "scanning" }));
  }, [macState.sourceMode, handleScanNativeMac]);

  const handleCompleteScan = useCallback(() => {
    setMacState((prev) => ({
      ...prev,
      scanStatus: prev.junkItems.some((i) => !i.cleaned) ? "review" : "cleaned",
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
    const targets = macState.junkItems.filter((i) => !i.cleaned && i.selected);
    if (targets.length === 0) return;

    executeRealCleanup({
      title: "Clean Real iMac System Junk",
      ids: targets.map((t) => t.id),
      paths: targets.map((t) => t.path),
      bytesEstimate: targets.reduce((s, t) => s + t.sizeBytes, 0),
      applyLocalState: (succeededIds) => {
        let freed = 0;
        setMacState((prev) => {
          const nextJunk = prev.junkItems.map((item) => {
            const shouldMark = succeededIds
              ? succeededIds.has(item.id)
              : !item.cleaned && item.selected;
            if (shouldMark) {
              freed += item.sizeBytes;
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
      },
    });
  }, [macState.junkItems, executeRealCleanup]);

  // Space Lens Handlers
  const handleToggleSpaceNode = useCallback((id: string) => {
    setMacState((prev) => ({
      ...prev,
      spaceLensRoot: toggleNodeSelected(prev.spaceLensRoot, id),
    }));
  }, []);

  const handleRemoveSelectedNodes = useCallback(() => {
    const selected = collectSelectedTreeNodes(macState.spaceLensRoot);
    if (selected.length === 0) return;

    executeRealCleanup({
      title: "Remove Selected Folders / Files",
      ids: selected.map((s) => s.id),
      paths: selected.map((s) => s.path),
      bytesEstimate: selected.reduce((sum, s) => sum + s.bytes, 0),
      applyLocalState: (succeededIds) => {
        const cleanSet = succeededIds ?? new Set(selected.map((s) => s.id));
        setMacState((prev) => {
          const res = markTreeIdsCleaned(prev.spaceLensRoot, cleanSet);
          return {
            ...prev,
            spaceLensRoot: res.node,
            reclaimedBytes: prev.reclaimedBytes + res.reclaimed,
          };
        });
      },
    });
  }, [macState.spaceLensRoot, executeRealCleanup]);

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
    const targets = macState.finderFiles.filter((f) => !f.cleaned && f.selected);
    if (targets.length === 0) return;

    executeRealCleanup({
      title: "Remove Large & Duplicate Files",
      ids: targets.map((t) => t.id),
      paths: targets.map((t) => t.path),
      bytesEstimate: targets.reduce((s, t) => s + t.sizeBytes, 0),
      applyLocalState: (succeededIds) => {
        let freed = 0;
        setMacState((prev) => ({
          ...prev,
          finderFiles: prev.finderFiles.map((f) => {
            const shouldMark = succeededIds
              ? succeededIds.has(f.id)
              : !f.cleaned && f.selected;
            if (shouldMark) {
              freed += f.sizeBytes;
              return { ...f, cleaned: true, selected: false };
            }
            return f;
          }),
          reclaimedBytes: prev.reclaimedBytes + freed,
        }));
      },
    });
  }, [macState.finderFiles, executeRealCleanup]);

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
    const targets = macState.installedApps.flatMap((app) =>
      app.components.filter((c) => !c.cleaned && c.selected),
    );
    if (targets.length === 0) return;

    executeRealCleanup({
      title: "Uninstall Selected Applications",
      ids: targets.map((t) => t.id),
      paths: targets.map((t) => t.path),
      bytesEstimate: targets.reduce((s, t) => s + t.sizeBytes, 0),
      applyLocalState: (succeededIds) => {
        let freed = 0;
        setMacState((prev) => ({
          ...prev,
          installedApps: prev.installedApps.map((app) => ({
            ...app,
            components: app.components.map((c) => {
              const shouldMark = succeededIds
                ? succeededIds.has(c.id)
                : !c.cleaned && c.selected;
              if (shouldMark) {
                freed += c.sizeBytes;
                return { ...c, cleaned: true, selected: false };
              }
              return c;
            }),
          })),
          reclaimedBytes: prev.reclaimedBytes + freed,
        }));
      },
    });
  }, [macState.installedApps, executeRealCleanup]);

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
    showToast("Selected browser caches only");
  }, [showToast]);

  const handleCleanSelectedPrivacy = useCallback(() => {
    const targets = macState.privacySources.flatMap((src) =>
      src.items.filter((i) => !i.cleaned && i.selected),
    );
    if (targets.length === 0) return;

    executeRealCleanup({
      title: "Clear Selected Browser Caches",
      ids: targets.map((t) => t.id),
      paths: targets.map((t) => t.path || t.detail),
      bytesEstimate: targets.reduce((s, t) => s + t.sizeBytes, 0),
      applyLocalState: (succeededIds) => {
        let freed = 0;
        setMacState((prev) => ({
          ...prev,
          privacySources: prev.privacySources.map((src) => ({
            ...src,
            items: src.items.map((item) => {
              const shouldMark = succeededIds
                ? succeededIds.has(item.id)
                : !item.cleaned && item.selected;
              if (shouldMark) {
                freed += item.sizeBytes;
                return { ...item, cleaned: true, selected: false };
              }
              return item;
            }),
          })),
          reclaimedBytes: prev.reclaimedBytes + freed,
        }));
      },
    });
  }, [macState.privacySources, executeRealCleanup]);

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
    async (prompt: string, engineOverride?: AiEngine) => {
      setAiOpen(true);
      const userMsgId = `msg-u-${Date.now()}`;
      const assistantMsgId = `msg-a-${Date.now() + 1}`;
      const engineUsed = engineOverride ?? activeEngine;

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
              } catch {
                // Ignore incomplete SSE lines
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

  // Applying Gemini Plan now selects the recommended items cleanly so user confirms real deletion/script!
  const handleApplyAiPlan = useCallback(
    (messageId: string, plan: AiRecommendationPlan) => {
      const junkSet = new Set(plan.recommendedJunkIds);
      const finderSet = new Set(plan.recommendedFinderIds);
      const startupSet = new Set(plan.recommendedStartupDisableIds);
      const privacySet = new Set(plan.recommendedPrivacyIds);

      let selectedCount = 0;

      setMacState((prev) => {
        const nextJunk = prev.junkItems.map((i) => {
          if (!i.cleaned && junkSet.has(i.id)) {
            selectedCount += 1;
            return { ...i, selected: true };
          }
          return i;
        });

        const nextFinder = prev.finderFiles.map((f) => {
          if (!f.cleaned && finderSet.has(f.id)) {
            selectedCount += 1;
            return { ...f, selected: true };
          }
          return f;
        });

        const nextAgents = prev.startupAgents.map((a) => {
          if (a.enabled && startupSet.has(a.id)) {
            selectedCount += 1;
            return { ...a, enabled: false };
          }
          return a;
        });

        const nextPrivacy = prev.privacySources.map((src) => ({
          ...src,
          items: src.items.map((it) => {
            if (!it.cleaned && privacySet.has(it.id)) {
              selectedCount += 1;
              return { ...it, selected: true };
            }
            return it;
          }),
        }));

        return {
          ...prev,
          junkItems: nextJunk,
          finderFiles: nextFinder,
          startupAgents: nextAgents,
          privacySources: nextPrivacy,
          scanStatus: nextJunk.some((i) => !i.cleaned && i.selected) ? "review" : prev.scanStatus,
        };
      });

      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, planApplied: true } : m)),
      );

      showToast(`Selected ${selectedCount} AI-recommended items for review & cleanup`);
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

  const handleSelectModule = useCallback(
    (mod: ModuleId) => {
      setActiveModule(mod);
      if (macState.sourceMode !== "unconnected") {
        setShowConnectView(false);
      }
    },
    [macState.sourceMode],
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
        onSelectModule={handleSelectModule}
        state={macState}
      />

      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        <TopBar
          activeModule={activeModule}
          deviceSummary={
            macState.sourceMode === "unconnected"
              ? "No iMac Connected"
              : macState.sourceMode === "demo"
                ? "Preview Sample · Click Connect iMac for real data"
                : `${macState.deviceName} · ${macState.chip} · ${macState.osVersion}`
          }
          aiOpen={aiOpen}
          activeEngine={activeEngine}
          hermesStatus={hermesStatus}
          onToggleAi={() => setAiOpen((o) => !o)}
          onOpenConnect={() => setShowConnectView(true)}
        />

        <div className="flex-1 min-h-0 flex">
          <main className="flex-1 min-w-0 overflow-hidden">
            {showConnectView || macState.sourceMode === "unconnected" ? (
              <ConnectMacView
                env={envInfo}
                hermesStatus={hermesStatus}
                scanning={scanBusy}
                scanProgressLabel={scanLabel}
                errorMsg={scanError}
                onScanBrowserPicker={handleScanBrowserPicker}
                onScanFileList={handleScanFileList}
                onImportSnapshotJson={handleImportSnapshotJson}
                onScanNativeMac={handleScanNativeMac}
                onScanViaHermes={handleScanViaHermes}
                onLoadPreviewSample={() => {
                  setMacState(createPreviewSampleState());
                  setShowConnectView(false);
                  setActiveModule("smart-scan");
                }}
                onCloseModal={
                  macState.sourceMode !== "unconnected"
                    ? () => setShowConnectView(false)
                    : undefined
                }
              />
            ) : (
              <>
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
              </>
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
            onSendMessage={(p) => handleSendAiMessage(p)}
            onApplyPlan={handleApplyAiPlan}
            explainedItem={explainedItem}
            onDismissExplain={() => setExplainedItem(null)}
          />
        </div>
      </div>

      <CleanupScriptModal
        open={Boolean(pendingScriptModal)}
        title={pendingScriptModal?.title ?? ""}
        summary={pendingScriptModal?.summary ?? ""}
        scriptText={pendingScriptModal?.scriptText ?? ""}
        hermesReachable={hermesStatus.reachable}
        onClose={() => setPendingScriptModal(null)}
        onRunViaHermes={(script) => {
          setPendingScriptModal(null);
          setActiveEngine("hermes");
          handleSendAiMessage(
            `Please execute this macOS cleanup script carefully on my iMac and report what was freed:\n\n\`\`\`zsh\n${script}\n\`\`\``,
            "hermes",
          );
        }}
        onMarkCleaned={() => pendingScriptModal?.applyCleanup()}
      />

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
