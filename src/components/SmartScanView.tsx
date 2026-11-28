import { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  Check,
  FolderCode,
  HardDrive,
  FileText,
  Mail,
  Trash2,
  Bot,
  ArrowRight,
  RotateCw,
} from "lucide-react";
import type { JunkCategory, JunkItem, MacSystemState } from "../types/system";
import { formatBytes } from "../utils/format";

interface SmartScanViewProps {
  state: MacSystemState;
  onStartScan: () => void;
  onCompleteScan: () => void;
  onToggleJunkItem: (id: string) => void;
  onToggleCategorySelect: (category: JunkCategory | "all", select: boolean) => void;
  onCleanSelectedJunk: () => void;
  onAskAiReview: (prompt: string) => void;
  onExplainItem: (item: { name: string; path: string; sizeLabel: string; context: string }) => void;
  onNavigateModule: (mod: "space-lens" | "file-finder" | "uninstaller" | "privacy") => void;
}

const CATEGORY_META: Array<{
  id: JunkCategory | "all";
  label: string;
  icon: typeof HardDrive;
}> = [
  { id: "all", label: "All Junk Categories", icon: Sparkles },
  { id: "dev-junk", label: "Developer & Xcode", icon: FolderCode },
  { id: "system-cache", label: "System & App Caches", icon: HardDrive },
  { id: "logs", label: "Diagnostic Logs", icon: FileText },
  { id: "mail", label: "Mail Attachments", icon: Mail },
  { id: "trash", label: "Trash Bins", icon: Trash2 },
];

export function SmartScanView({
  state,
  onStartScan,
  onCompleteScan,
  onToggleJunkItem,
  onToggleCategorySelect,
  onCleanSelectedJunk,
  onAskAiReview,
  onExplainItem,
  onNavigateModule,
}: SmartScanViewProps) {
  const [activeCategory, setActiveCategory] = useState<JunkCategory | "all">("all");
  const [scanProgress, setScanProgress] = useState(0);
  const [scanPhaseLabel, setScanPhaseLabel] = useState("Inspecting System Caches...");

  useEffect(() => {
    if (state.scanStatus !== "scanning") {
      setScanProgress(0);
      return;
    }

    const phases = [
      { pct: 28, label: "Analyzing System & Application Caches..." },
      { pct: 64, label: "Scanning Xcode DerivedData & Package Caches..." },
      { pct: 92, label: "Checking Privacy Traces & Startup Agents..." },
      { pct: 100, label: "Scan Complete" },
    ];

    let step = 0;
    setScanProgress(12);
    setScanPhaseLabel(phases[0].label);

    const timer = window.setInterval(() => {
      step += 1;
      if (step < phases.length) {
        setScanProgress(phases[step].pct);
        setScanPhaseLabel(phases[step].label);
      } else {
        window.clearInterval(timer);
        onCompleteScan();
      }
    }, 520);

    return () => window.clearInterval(timer);
  }, [state.scanStatus, onCompleteScan]);

  const remainingJunk = useMemo(
    () => state.junkItems.filter((item) => !item.cleaned),
    [state.junkItems],
  );

  const visibleJunk = useMemo(() => {
    if (activeCategory === "all") return remainingJunk;
    return remainingJunk.filter((i) => i.category === activeCategory);
  }, [remainingJunk, activeCategory]);

  const selectedBytes = useMemo(
    () => remainingJunk.filter((i) => i.selected).reduce((s, i) => s + i.sizeBytes, 0),
    [remainingJunk],
  );

  const totalRemainingBytes = useMemo(
    () => remainingJunk.reduce((s, i) => s + i.sizeBytes, 0),
    [remainingJunk],
  );

  const selectedCount = remainingJunk.filter((i) => i.selected).length;

  const privacyBytes = state.privacySources.reduce(
    (sum, s) => sum + s.items.filter((i) => !i.cleaned).reduce((a, b) => a + b.sizeBytes, 0),
    0,
  );
  const heavyStartupCount = state.startupAgents.filter(
    (a) => a.enabled && a.cpuImpact === "High",
  ).length;

  // 1. IDLE / SCANNING HERO STATE
  if (state.scanStatus === "idle" || state.scanStatus === "scanning") {
    const isScanning = state.scanStatus === "scanning";

    return (
      <div className="h-full flex flex-col items-center justify-center px-6 py-10">
        <div className="max-w-2xl w-full flex flex-col items-center text-center">
          {/* Orbital Scan Ring */}
          <div className="relative w-52 h-52 flex items-center justify-center mb-8">
            <svg
              viewBox="0 0 200 200"
              className={`w-full h-full ${isScanning ? "animate-spin" : ""}`}
              style={{ animationDuration: "8s" }}
            >
              <defs>
                <linearGradient id="scanRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#EC4899" />
                  <stop offset="50%" stopColor="#8B5CF6" />
                  <stop offset="100%" stopColor="#06B6D4" />
                </linearGradient>
              </defs>
              <circle
                cx="100"
                cy="100"
                r="90"
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="1.5"
              />
              <circle
                cx="100"
                cy="100"
                r="90"
                fill="none"
                stroke="url(#scanRingGrad)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="180 390"
              />
              <circle
                cx="100"
                cy="100"
                r="74"
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
                strokeDasharray="4 6"
              />
            </svg>

            <button
              type="button"
              disabled={isScanning}
              onClick={onStartScan}
              className="absolute w-36 h-36 rounded-full bg-gradient-to-br from-pink-500/90 via-rose-500/85 to-violet-600/90 hover:from-pink-500 hover:to-violet-500 text-white shadow-2xl shadow-pink-500/25 flex flex-col items-center justify-center transition-transform duration-150 hover:scale-[1.03] active:scale-[0.98] disabled:opacity-90 disabled:cursor-wait cursor-pointer"
            >
              {isScanning ? (
                <>
                  <span className="font-mono tabular-nums text-2xl font-semibold">
                    {scanProgress}%
                  </span>
                  <span className="text-xs text-pink-100 mt-1">Scanning</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-7 h-7 mb-1.5" />
                  <span className="font-display text-lg font-semibold tracking-tight">
                    Scan
                  </span>
                </>
              )}
            </button>
          </div>

          <h1 className="font-display text-3xl font-semibold tracking-tight text-white mb-2">
            {isScanning ? "Inspecting Macintosh HD" : "Welcome to CleanSweep X"}
          </h1>
          <p className="text-sm text-slate-400 max-w-lg mb-8">
            {isScanning
              ? scanPhaseLabel
              : "Run a unified diagnostic across system caches, Xcode build artifacts, privacy traces, and heavy startup agents."}
          </p>

          {/* 3-Column Target Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full text-left border-t border-white/[0.08] pt-6">
            <div className="px-3 py-2">
              <div className="text-xs text-pink-400 font-medium mb-1">System Cleanup</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-slate-100">
                {formatBytes(totalRemainingBytes)}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {remainingJunk.length} junk locations ready
              </div>
            </div>
            <div className="px-3 py-2">
              <div className="text-xs text-emerald-400 font-medium mb-1">Privacy Traces</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-slate-100">
                {formatBytes(privacyBytes)}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Browsers & recent histories
              </div>
            </div>
            <div className="px-3 py-2">
              <div className="text-xs text-violet-400 font-medium mb-1">Speed & Agents</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-slate-100">
                {heavyStartupCount} heavy
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Background launch agents
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. CLEANED / ZERO-CLUTTER SUMMARY STATE
  if (state.scanStatus === "cleaned" || remainingJunk.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-6 py-10">
        <div className="max-w-xl w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-xl p-8 text-center">
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-5">
            <Check className="w-7 h-7" />
          </div>
          <h2 className="font-display text-2xl font-semibold text-white mb-2">
            Your Mac is Clean and Optimized
          </h2>
          <p className="text-sm text-slate-400 mb-6">
            Total space reclaimed this session:{" "}
            <span className="font-mono tabular-nums text-emerald-400 font-semibold">
              {formatBytes(state.reclaimedBytes)}
            </span>
            . Continue exploring large media folders in Space Lens or audit startup items.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onStartScan}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-white/[0.06] hover:bg-white/[0.11] text-slate-200 border border-white/[0.08] transition-colors cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Scan Again</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateModule("space-lens")}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/30 transition-colors cursor-pointer"
            >
              <span>Open Space Lens</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. REVIEW & CLEAN STATE
  return (
    <div className="h-full flex flex-col">
      {/* Top Summary Bar */}
      <div className="px-6 py-5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-white">
            System Junk Ready to Clean
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {remainingJunk.length} categories inspected ·{" "}
            <span className="font-mono tabular-nums text-pink-300">
              {formatBytes(totalRemainingBytes)}
            </span>{" "}
            reclaimable without affecting active apps
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              onAskAiReview(
                "Review my current System Junk items and tell me which ones are completely safe to clean right now vs what I might want to keep.",
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-400/30 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Ask AI to Review</span>
          </button>

          <button
            type="button"
            onClick={onStartScan}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white/[0.05] hover:bg-white/[0.09] text-slate-300 border border-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Rescan</span>
          </button>
        </div>
      </div>

      {/* Split Category + Items List */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Left Category Filter */}
        <div className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] p-4 space-y-1">
          {CATEGORY_META.map((cat) => {
            const Icon = cat.icon;
            const catBytes =
              cat.id === "all"
                ? totalRemainingBytes
                : remainingJunk
                    .filter((i) => i.category === cat.id)
                    .reduce((s, i) => s + i.sizeBytes, 0);
            const active = activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                  active
                    ? "bg-pink-500/15 text-pink-200 font-medium border border-pink-500/25"
                    : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{cat.label}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                  {formatBytes(catBytes)}
                </span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-white/[0.06] flex items-center gap-2 px-1">
            <button
              type="button"
              onClick={() => onToggleCategorySelect(activeCategory, true)}
              className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              Select all
            </button>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => onToggleCategorySelect(activeCategory, false)}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Clear selection
            </button>
          </div>
        </div>

        {/* Right Item Rows */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {visibleJunk.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              All items in this category have been cleaned.
            </div>
          ) : (
            visibleJunk.map((item: JunkItem) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-white/[0.025] transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={item.selected}
                    aria-label={`Select ${item.name}`}
                    onClick={() => onToggleJunkItem(item.id)}
                    className={`mt-0.5 w-4.5 h-4.5 rounded flex items-center justify-center border transition-colors shrink-0 cursor-pointer ${
                      item.selected
                        ? "bg-pink-500 border-pink-400 text-white"
                        : "border-slate-600 bg-transparent hover:border-slate-400"
                    }`}
                  >
                    {item.selected && <Check className="w-3 h-3" />}
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100 truncate">
                        {item.name}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                      {item.path}
                    </div>
                    <div className="text-xs text-slate-400 mt-1">{item.note}</div>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onExplainItem({
                        name: item.name,
                        path: item.path,
                        sizeLabel: formatBytes(item.sizeBytes),
                        context: "Smart Scan System Junk",
                      })
                    }
                    className="text-xs text-violet-300 hover:text-violet-200 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Explain
                  </button>
                  <span className="w-20 text-right font-mono tabular-nums text-sm font-medium text-slate-200">
                    {formatBytes(item.sizeBytes)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Bottom Action Footer */}
      <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0B111E]/70 flex items-center justify-between gap-4">
        <div className="text-xs text-slate-400">
          <span className="font-mono tabular-nums text-slate-200 font-medium">
            {selectedCount}
          </span>{" "}
          items selected ·{" "}
          <span className="font-mono tabular-nums text-pink-300 font-medium">
            {formatBytes(selectedBytes)}
          </span>{" "}
          to reclaim
        </div>

        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={onCleanSelectedJunk}
          className="px-5 py-2 rounded-lg text-sm font-medium bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-400 hover:to-rose-400 text-white shadow-lg shadow-pink-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap cursor-pointer"
        >
          Clean {selectedBytes > 0 ? formatBytes(selectedBytes) : "Selected"}
        </button>
      </div>
    </div>
  );
}
