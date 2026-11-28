import { Bot, RotateCcw } from "lucide-react";
import type { AiEngine, HermesStatus, ModuleId } from "../types/system";

interface TopBarProps {
  activeModule: ModuleId;
  deviceSummary: string;
  aiOpen: boolean;
  activeEngine: AiEngine;
  hermesStatus: HermesStatus;
  onToggleAi: () => void;
  onResetSnapshot: () => void;
}

const MODULE_TITLES: Record<ModuleId, string> = {
  "smart-scan": "Smart Scan & System Junk",
  "space-lens": "Space Lens Storage Map",
  "file-finder": "Large, Old & Duplicate Files",
  uninstaller: "App Uninstaller & Startup",
  privacy: "Privacy & Browser Traces",
};

export function TopBar({
  activeModule,
  deviceSummary,
  aiOpen,
  activeEngine,
  hermesStatus,
  onToggleAi,
  onResetSnapshot,
}: TopBarProps) {
  const engineLabel =
    activeEngine === "hermes"
      ? hermesStatus.reachable
        ? "Hermes-Agent · Live"
        : "Hermes-Agent"
      : "AI Advisor";

  return (
    <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#0B111E]/65 backdrop-blur-xl px-6 flex items-center justify-between gap-8">
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-sm font-medium text-slate-100 whitespace-nowrap shrink-0">
          {MODULE_TITLES[activeModule]}
        </span>
        <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
          /
        </span>
        <span className="text-xs text-slate-400 truncate hidden sm:inline">
          {deviceSummary}
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onResetSnapshot}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
          <span>Restore Snapshot</span>
        </button>

        <button
          type="button"
          onClick={onToggleAi}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            aiOpen
              ? "bg-violet-500 text-white shadow-sm shadow-violet-500/25"
              : "bg-violet-500/15 text-violet-200 hover:bg-violet-500/25 border border-violet-400/30"
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <span>{engineLabel}</span>
        </button>
      </div>
    </header>
  );
}
