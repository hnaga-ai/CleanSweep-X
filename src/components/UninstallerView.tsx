import { useMemo, useState } from "react";
import {
  Search,
  ChevronDown,
  ChevronRight,
  Check,
  Trash2,
  Bot,
  Cpu,
} from "lucide-react";
import type { AppBundle, StartupAgent } from "../types/system";
import { formatBytes } from "../utils/format";

interface UninstallerViewProps {
  apps: AppBundle[];
  agents: StartupAgent[];
  onToggleAppComponent: (appId: string, componentId: string) => void;
  onToggleWholeApp: (appId: string, select: boolean) => void;
  onUninstallSelected: () => void;
  onToggleStartupAgent: (agentId: string) => void;
  onAskAiStartupAudit: (prompt: string) => void;
  onExplainItem: (item: { name: string; path: string; sizeLabel: string; context: string }) => void;
}

export function UninstallerView({
  apps,
  agents,
  onToggleAppComponent,
  onToggleWholeApp,
  onUninstallSelected,
  onToggleStartupAgent,
  onAskAiStartupAudit,
  onExplainItem,
}: UninstallerViewProps) {
  const [tab, setTab] = useState<"uninstaller" | "startup">("uninstaller");
  const [search, setSearch] = useState("");
  const [expandedAppId, setExpandedAppId] = useState<string | null>("app-docker");

  const activeApps = useMemo(() => {
    return apps
      .filter((app) => app.components.some((c) => !c.cleaned))
      .filter((app) => {
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return (
          app.name.toLowerCase().includes(q) ||
          app.vendor.toLowerCase().includes(q) ||
          app.category.toLowerCase().includes(q)
        );
      });
  }, [apps, search]);

  const selectedComponents = apps.flatMap((app) =>
    app.components.filter((c) => !c.cleaned && c.selected),
  );
  const selectedBytes = selectedComponents.reduce((s, c) => s + c.sizeBytes, 0);

  const filteredAgents = useMemo(() => {
    if (!search.trim()) return agents;
    const q = search.trim().toLowerCase();
    return agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.publisher.toLowerCase().includes(q) ||
        a.path.toLowerCase().includes(q),
    );
  }, [agents, search]);

  const activeRamMB = agents
    .filter((a) => a.enabled)
    .reduce((s, a) => s + a.ramImpactMB, 0);
  const savedRamMB = agents
    .filter((a) => !a.enabled)
    .reduce((s, a) => s + a.ramImpactMB, 0);

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.05] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab("uninstaller")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === "uninstaller"
                ? "bg-violet-500 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            App Uninstaller ({activeApps.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("startup")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === "startup"
                ? "bg-violet-500 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Startup & Launch Agents ({agents.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === "uninstaller" ? "Filter applications..." : "Filter launch agents..."
              }
              className="pl-8 pr-3 py-1.5 w-56 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400/60"
            />
          </div>

          {tab === "startup" && (
            <button
              type="button"
              onClick={() =>
                onAskAiStartupAudit(
                  "Audit my enabled macOS Launch Agents and Login Items. Recommend which high-RAM background agents can be safely disabled to speed up boot without breaking daily developer or media apps.",
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-400/30 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>AI Startup Audit</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        {tab === "uninstaller" ? (
          activeApps.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-400">
              {apps.length === 0
                ? "No macOS applications loaded yet. Use Connect iMac → Terminal Snapshot, Hermes-Agent Sync, or run CleanSweep X locally on your iMac."
                : "No matching applications found."}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {activeApps.map((app) => {
                const liveComponents = app.components.filter((c) => !c.cleaned);
                const appTotal = liveComponents.reduce((s, c) => s + c.sizeBytes, 0);
                const allSelected = liveComponents.every((c) => c.selected);
                const someSelected = liveComponents.some((c) => c.selected);
                const isExpanded = expandedAppId === app.id;

                return (
                  <div key={app.id} className="transition-colors">
                    <div className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-white/[0.025]">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={allSelected ? true : someSelected ? "mixed" : false}
                          aria-label={`Select all components of ${app.name}`}
                          onClick={() => onToggleWholeApp(app.id, !allSelected)}
                          className={`w-4.5 h-4.5 rounded flex items-center justify-center border shrink-0 cursor-pointer ${
                            allSelected
                              ? "bg-violet-500 border-violet-400 text-white"
                              : someSelected
                                ? "bg-violet-500/40 border-violet-400 text-white"
                                : "border-slate-600 hover:border-slate-400"
                          }`}
                        >
                          {(allSelected || someSelected) && <Check className="w-3 h-3" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => setExpandedAppId(isExpanded ? null : app.id)}
                          aria-label={`Expand ${app.name} leftovers`}
                          className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>

                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-display font-bold text-white shrink-0"
                          style={{ backgroundColor: app.accentColor }}
                        >
                          {app.initials}
                        </div>

                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-100 truncate">
                            {app.name}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {app.vendor} · v{app.version} · Last used {app.lastUsed}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <span className="text-xs text-slate-500 hidden sm:inline">
                          {liveComponents.length} items
                        </span>
                        <span className="w-20 text-right font-mono tabular-nums text-sm font-medium text-slate-200">
                          {formatBytes(appTotal)}
                        </span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="bg-black/20 border-t border-white/[0.05] pl-16 pr-6 py-2 divide-y divide-white/[0.04]">
                        {liveComponents.map((comp) => (
                          <div
                            key={comp.id}
                            className="flex items-center justify-between gap-4 py-2 text-xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={comp.selected}
                                onClick={() => onToggleAppComponent(app.id, comp.id)}
                                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 cursor-pointer ${
                                  comp.selected
                                    ? "bg-violet-500 border-violet-400 text-white"
                                    : "border-slate-600 hover:border-slate-400"
                                }`}
                              >
                                {comp.selected && <Check className="w-2.5 h-2.5" />}
                              </button>
                              <div className="min-w-0">
                                <span className="text-slate-200 font-medium">
                                  {comp.label}
                                </span>
                                <span className="text-slate-500 ml-2 font-mono truncate">
                                  {comp.path}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-4 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onExplainItem({
                                    name: `${app.name} — ${comp.label}`,
                                    path: comp.path,
                                    sizeLabel: formatBytes(comp.sizeBytes),
                                    context: `App Uninstaller component (${comp.kind})`,
                                  })
                                }
                                className="text-violet-300 hover:text-violet-200 hover:underline cursor-pointer"
                              >
                                Explain
                              </button>
                              <span className="w-20 text-right font-mono tabular-nums text-slate-300">
                                {formatBytes(comp.sizeBytes)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div>
            {/* Startup Summary Strip */}
            <div className="px-6 py-3.5 border-b border-white/[0.06] bg-white/[0.02] flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="text-slate-400">
                Active startup footprint:{" "}
                <span className="font-mono tabular-nums text-slate-100 font-semibold">
                  {activeRamMB} MB RAM
                </span>
              </div>
              {savedRamMB > 0 && (
                <div className="text-emerald-400 font-medium">
                  Freed on login:{" "}
                  <span className="font-mono tabular-nums font-semibold">
                    {savedRamMB} MB RAM
                  </span>
                </div>
              )}
            </div>

            <div className="divide-y divide-white/[0.06]">
              {filteredAgents.map((agent) => (
                <div
                  key={agent.id}
                  className="flex items-center justify-between gap-4 px-6 py-3.5 hover:bg-white/[0.025]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`text-sm font-medium ${
                          agent.enabled ? "text-slate-100" : "text-slate-500 line-through"
                        }`}
                      >
                        {agent.name}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          agent.cpuImpact === "High"
                            ? "text-amber-400"
                            : agent.cpuImpact === "Medium"
                              ? "text-cyan-400"
                              : "text-slate-500"
                        }`}
                      >
                        {agent.cpuImpact} impact
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono truncate mt-0.5">
                      {agent.kind} · {agent.path}
                    </div>
                  </div>

                  <div className="flex items-center gap-5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onExplainItem({
                          name: agent.name,
                          path: agent.path,
                          sizeLabel: `${agent.ramImpactMB} MB RAM`,
                          context: `macOS ${agent.kind} by ${agent.publisher}`,
                        })
                      }
                      className="text-xs text-violet-300 hover:text-violet-200 hover:underline cursor-pointer"
                    >
                      Explain
                    </button>

                    <span className="w-20 text-right font-mono tabular-nums text-xs text-slate-300">
                      {agent.ramImpactMB} MB
                    </span>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={agent.enabled}
                      aria-label={`Toggle ${agent.name}`}
                      onClick={() => onToggleStartupAgent(agent.id)}
                      className={`w-10 h-5.5 rounded-full p-0.5 transition-colors cursor-pointer ${
                        agent.enabled ? "bg-violet-500" : "bg-slate-700"
                      }`}
                    >
                      <span
                        className={`block w-4.5 h-4.5 rounded-full bg-white transition-transform ${
                          agent.enabled ? "translate-x-4.5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer for Uninstaller */}
      {tab === "uninstaller" && (
        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0B111E]/75 flex items-center justify-between gap-4">
          <div className="text-xs text-slate-400">
            <span className="font-mono tabular-nums text-slate-200 font-medium">
              {selectedComponents.length}
            </span>{" "}
            components selected ·{" "}
            <span className="font-mono tabular-nums text-violet-300 font-medium">
              {formatBytes(selectedBytes)}
            </span>
          </div>

          <button
            type="button"
            disabled={selectedComponents.length === 0}
            onClick={onUninstallSelected}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-violet-500 hover:bg-violet-400 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Uninstall Selected</span>
          </button>
        </div>
      )}
    </div>
  );
}
