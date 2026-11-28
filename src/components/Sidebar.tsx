import {
  Sparkles,
  Layers,
  FileSearch,
  PackageX,
  ShieldCheck,
  HardDrive,
} from "lucide-react";
import type { MacSystemState, ModuleId } from "../types/system";
import { computeDiskMetrics, formatBytes } from "../utils/format";

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  state: MacSystemState;
}

export function Sidebar({ activeModule, onSelectModule, state }: SidebarProps) {
  const metrics = computeDiskMetrics(state);

  const junkBytes = state.junkItems
    .filter((i) => !i.cleaned)
    .reduce((s, i) => s + i.sizeBytes, 0);

  const duplicateCount = state.finderFiles.filter(
    (f) => !f.cleaned && f.checksumGroupId && !f.isPrimaryCopy,
  ).length;

  const activeAppsCount = state.installedApps.filter((app) =>
    app.components.some((c) => !c.cleaned),
  ).length;

  const privacyBytes = state.privacySources.reduce(
    (s, src) =>
      s + src.items.filter((i) => !i.cleaned).reduce((a, b) => a + b.sizeBytes, 0),
    0,
  );

  const navItems: Array<{
    id: ModuleId;
    label: string;
    meta: string;
    icon: typeof Sparkles;
    accentClass: string;
  }> = [
    {
      id: "smart-scan",
      label: "Smart Scan",
      meta: junkBytes > 0 ? formatBytes(junkBytes) : "Clean",
      icon: Sparkles,
      accentClass: "text-pink-400",
    },
    {
      id: "space-lens",
      label: "Space Lens",
      meta: formatBytes(metrics.usedBytes, 0),
      icon: Layers,
      accentClass: "text-cyan-400",
    },
    {
      id: "file-finder",
      label: "Large & Duplicates",
      meta: duplicateCount > 0 ? `${duplicateCount} dupes` : `${state.finderFiles.filter((f) => !f.cleaned).length} files`,
      icon: FileSearch,
      accentClass: "text-amber-400",
    },
    {
      id: "uninstaller",
      label: "Apps & Startup",
      meta: `${activeAppsCount} apps`,
      icon: PackageX,
      accentClass: "text-violet-400",
    },
    {
      id: "privacy",
      label: "Privacy Cleaner",
      meta: privacyBytes > 0 ? formatBytes(privacyBytes) : "Clean",
      icon: ShieldCheck,
      accentClass: "text-emerald-400",
    },
  ];

  return (
    <aside className="w-64 shrink-0 border-r border-white/[0.08] bg-[#0B111E]/85 backdrop-blur-2xl flex flex-col justify-between p-4 select-none">
      <div>
        {/* Brand Zone */}
        <div className="flex items-center gap-3 px-2.5 pt-1 pb-6">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-pink-500/90 to-rose-500/80 flex items-center justify-center shadow-sm shadow-pink-500/20">
            <svg
              viewBox="0 0 24 24"
              className="w-4.5 h-4.5 text-white"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M12 3v3m0 12v3M4.93 4.93l2.12 2.12m9.9 9.9l2.12 2.12M3 12h3m12 0h3M4.93 19.07l2.12-2.12m9.9-9.9l2.12-2.12" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </div>
          <span className="font-display text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap">
            CleanSweep X
          </span>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Cleaner Modules" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectModule(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors duration-150 cursor-pointer ${
                  active
                    ? "bg-white/[0.09] text-white font-medium"
                    : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? item.accentClass : "text-slate-500"
                    }`}
                  />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                  {item.meta}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Unified Macintosh HD Meter */}
      <div className="border-t border-white/[0.08] pt-4 px-2 space-y-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
            <span>
              {state.sourceMode === "browser-folder"
                ? "Scanned Folder"
                : "Macintosh HD"}
            </span>
          </span>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {state.sourceMode === "unconnected"
              ? "Not synced"
              : state.sourceMode === "browser-folder"
                ? formatBytes(metrics.usedBytes, 1)
                : `${metrics.usedPercent}% used`}
          </span>
        </div>

        <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-pink-500 to-rose-500 transition-all duration-300"
            style={{
              width: `${state.sourceMode === "unconnected" ? 0 : metrics.usedPercent}%`,
            }}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
          {state.sourceMode === "unconnected" ? (
            <span>Connect your iMac to inspect</span>
          ) : state.sourceMode === "browser-folder" ? (
            <>
              <span>{state.spaceLensRoot.name}</span>
              <span>Local</span>
            </>
          ) : (
            <>
              <span>{formatBytes(metrics.freeBytes, 1)} free</span>
              <span>{formatBytes(metrics.totalBytes, 0)}</span>
            </>
          )}
        </div>

        {state.reclaimedBytes > 0 && (
          <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs">
            <span className="text-emerald-400 font-medium">Reclaimed</span>
            <span className="font-mono tabular-nums text-emerald-300 font-medium">
              +{formatBytes(state.reclaimedBytes, 1)}
            </span>
          </div>
        )}
      </div>
    </aside>
  );
}
