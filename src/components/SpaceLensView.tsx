import { useMemo, useState } from "react";
import {
  Folder,
  File as FileIcon,
  ChevronRight,
  ArrowLeft,
  Check,
  Lock,
  Bot,
  Trash2,
} from "lucide-react";
import type { MacSystemState, StorageNode } from "../types/system";
import { computeNodeBytes, formatBytes } from "../utils/format";
import {
  SpaceLensDiskChart,
  type DiskCategoryId,
} from "./SpaceLensDiskChart";

interface SpaceLensViewProps {
  state: MacSystemState;
  onToggleSelectNode: (id: string) => void;
  onRemoveSelectedNodes: () => void;
  onExplainItem: (item: { name: string; path: string; sizeLabel: string; context: string }) => void;
}

const ACCENT_TILE_MAP: Record<StorageNode["accent"], string> = {
  cyan: "from-cyan-500/20 to-sky-500/10 border-cyan-400/25 hover:border-cyan-400/50",
  pink: "from-pink-500/20 to-rose-500/10 border-pink-400/25 hover:border-pink-400/50",
  violet: "from-violet-500/20 to-indigo-500/10 border-violet-400/25 hover:border-violet-400/50",
  amber: "from-amber-500/20 to-orange-500/10 border-amber-400/25 hover:border-amber-400/50",
  emerald: "from-emerald-500/20 to-teal-500/10 border-emerald-400/25 hover:border-emerald-400/50",
  slate: "from-slate-600/20 to-slate-700/10 border-slate-500/25 hover:border-slate-400/40",
};

function findPathTrail(node: StorageNode, targetId: string): StorageNode[] | null {
  if (node.id === targetId) return [node];
  if (!node.children) return null;
  for (const child of node.children) {
    const sub = findPathTrail(child, targetId);
    if (sub) return [node, ...sub];
  }
  return null;
}

function collectSelectedSummary(node: StorageNode): { count: number; bytes: number } {
  if (node.cleaned) return { count: 0, bytes: 0 };
  if (node.selected && !node.protectedSystem) {
    return { count: 1, bytes: computeNodeBytes(node) };
  }
  if (!node.children) return { count: 0, bytes: 0 };
  return node.children.reduce(
    (acc, child) => {
      const sub = collectSelectedSummary(child);
      return { count: acc.count + sub.count, bytes: acc.bytes + sub.bytes };
    },
    { count: 0, bytes: 0 },
  );
}

function nodeMatchesCategory(node: StorageNode, cat: DiskCategoryId | null): boolean {
  if (!cat || cat === "free") return true;
  const p = node.path.toLowerCase();
  if (cat === "system") return Boolean(node.protectedSystem) || p.startsWith("/system");
  if (cat === "applications") return p.startsWith("/applications");
  if (cat === "media") {
    return p.includes("/movies") || p.includes("logic") || p.includes("prores") || p.includes("obs");
  }
  if (cat === "caches") {
    return (
      p.includes("node_modules") ||
      p.includes("gguf") ||
      p.includes("docker") ||
      p.includes("installers") ||
      p.includes("updates") ||
      p.includes("/library") ||
      p.includes("/downloads")
    );
  }
  return p.includes("users") || p.includes("projects") || p.includes("archives") || p.includes("mobilesync");
}

export function SpaceLensView({
  state,
  onToggleSelectNode,
  onRemoveSelectedNodes,
  onExplainItem,
}: SpaceLensViewProps) {
  const root = state.spaceLensRoot;
  const [currentFolderId, setCurrentFolderId] = useState<string>(root.id);
  const [selectedCategory, setSelectedCategory] = useState<DiskCategoryId | null>(null);

  const trail = useMemo(() => {
    return findPathTrail(root, currentFolderId) ?? [root];
  }, [root, currentFolderId]);

  const currentFolder = trail[trail.length - 1];

  const activeChildren = useMemo(() => {
    const list = (currentFolder.children ?? []).filter(
      (c) => !c.cleaned && computeNodeBytes(c) > 0,
    );
    return [...list].sort((a, b) => computeNodeBytes(b) - computeNodeBytes(a));
  }, [currentFolder]);

  const currentFolderBytes = computeNodeBytes(currentFolder);
  const selectedSummary = useMemo(() => collectSelectedSummary(root), [root]);

  return (
    <div className="h-full flex flex-col">
      {/* Breadcrumb & AI Inspector Bar */}
      <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          {trail.length > 1 && (
            <button
              type="button"
              onClick={() => setCurrentFolderId(trail[trail.length - 2].id)}
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 border border-white/[0.08] cursor-pointer"
              aria-label="Go up one folder"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <nav aria-label="Folder Breadcrumbs" className="flex items-center gap-1 text-xs overflow-x-auto">
            {trail.map((node, idx) => {
              const isLast = idx === trail.length - 1;
              return (
                <div key={node.id} className="flex items-center gap-1 shrink-0">
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-600" />}
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(node.id)}
                    className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      isLast
                        ? "text-white font-medium bg-white/[0.08]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {node.name}
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-400">
            Folder total: <strong className="text-slate-100">{formatBytes(currentFolderBytes)}</strong>
          </span>
          <button
            type="button"
            onClick={() =>
              onExplainItem({
                name: currentFolder.name,
                path: currentFolder.path,
                sizeLabel: formatBytes(currentFolderBytes),
                context: "Space Lens directory inspection",
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-400/30 transition-colors cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Explain Folder</span>
          </button>
        </div>
      </div>

      {/* Main Content: D3 Usage Breakdown + Proportional Visual Map + Child List */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <SpaceLensDiskChart
          state={state}
          activeCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
        />

        {activeChildren.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-12 text-center">
            <p className="text-sm text-slate-300 mb-2">This directory is now empty.</p>
            {trail.length > 1 && (
              <button
                type="button"
                onClick={() => setCurrentFolderId(trail[trail.length - 2].id)}
                className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                Return to parent directory
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Proportional Visual Storage Tiles */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-xs font-medium text-slate-400">
                    Proportional Storage Map · Click a folder to drill down
                  </h2>
                  {selectedCategory && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory(null)}
                      className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      Clear highlight
                    </button>
                  )}
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {activeChildren.length} entries
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                {activeChildren.map((child) => {
                  const childBytes = computeNodeBytes(child);
                  const ratio = currentFolderBytes > 0 ? childBytes / currentFolderBytes : 0;
                  const pct = Math.max(1, Math.round(ratio * 100));
                  const spanClass =
                    ratio >= 0.42
                      ? "md:col-span-6"
                      : ratio >= 0.22
                        ? "md:col-span-4"
                        : "md:col-span-3";
                  const canDrill = Boolean(child.children && child.children.length > 0);
                  const highlighted = nodeMatchesCategory(child, selectedCategory);

                  return (
                    <div
                      key={child.id}
                      onClick={() => {
                        if (canDrill) setCurrentFolderId(child.id);
                      }}
                      className={`${spanClass} group relative rounded-xl bg-gradient-to-br ${
                        ACCENT_TILE_MAP[child.accent]
                      } border p-4 min-h-[132px] flex flex-col justify-between transition-all duration-150 ${
                        canDrill ? "cursor-pointer" : ""
                      } ${highlighted ? "opacity-100" : "opacity-35"}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {child.kind === "folder" ? (
                            <Folder className="w-4 h-4 text-slate-200 shrink-0" />
                          ) : (
                            <FileIcon className="w-4 h-4 text-slate-200 shrink-0" />
                          )}
                          <span className="text-sm font-medium text-white truncate">
                            {child.name}
                          </span>
                        </div>

                        {child.protectedSystem ? (
                          <span
                            title="Protected macOS System Volume"
                            className="inline-flex items-center gap-1 text-[11px] text-slate-400 shrink-0"
                          >
                            <Lock className="w-3 h-3" />
                            <span>OS</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={child.selected}
                            aria-label={`Select ${child.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSelectNode(child.id);
                            }}
                            className={`w-4.5 h-4.5 rounded flex items-center justify-center border transition-colors shrink-0 cursor-pointer ${
                              child.selected
                                ? "bg-cyan-500 border-cyan-400 text-slate-950"
                                : "border-white/25 bg-black/25 hover:border-white/50"
                            }`}
                          >
                            {child.selected && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </button>
                        )}
                      </div>

                      <div className="mt-4 flex items-end justify-between gap-2">
                        <div>
                          <div className="font-mono tabular-nums text-lg font-semibold text-white">
                            {formatBytes(childBytes)}
                          </div>
                          <div className="text-xs font-mono text-slate-400 truncate max-w-[180px]">
                            {child.path}
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="font-mono tabular-nums text-xs text-slate-300">
                            {pct}%
                          </span>
                          {canDrill && (
                            <div className="text-[11px] text-cyan-300/80 group-hover:text-cyan-200 mt-0.5">
                              Open →
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Structured Directory Table */}
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between text-xs text-slate-400">
                <span>Item Details</span>
                <span>Size</span>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {activeChildren.map((child) => {
                  const childBytes = computeNodeBytes(child);
                  const canDrill = Boolean(child.children && child.children.length > 0);
                  return (
                    <div
                      key={child.id}
                      className="flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-white/[0.03] text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {!child.protectedSystem ? (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={child.selected}
                            onClick={() => onToggleSelectNode(child.id)}
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 cursor-pointer ${
                              child.selected
                                ? "bg-cyan-500 border-cyan-400 text-slate-950"
                                : "border-slate-600 hover:border-slate-400"
                            }`}
                          >
                            {child.selected && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </button>
                        ) : (
                          <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <button
                          type="button"
                          disabled={!canDrill}
                          onClick={() => canDrill && setCurrentFolderId(child.id)}
                          className={`text-left truncate ${
                            canDrill
                              ? "text-slate-100 hover:text-cyan-300 cursor-pointer"
                              : "text-slate-300 cursor-default"
                          }`}
                        >
                          {child.name}
                        </button>
                        <span className="text-xs font-mono text-slate-500 truncate hidden md:inline">
                          {child.path}
                        </span>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onExplainItem({
                              name: child.name,
                              path: child.path,
                              sizeLabel: formatBytes(childBytes),
                              context: "Space Lens item",
                            })
                          }
                          className="text-xs text-violet-300 hover:text-violet-200 hover:underline cursor-pointer"
                        >
                          Explain
                        </button>
                        <span className="w-20 text-right font-mono tabular-nums text-slate-200">
                          {formatBytes(childBytes)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom Selection Action Bar */}
      {selectedSummary.count > 0 && (
        <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#0B111E]/80 flex items-center justify-between gap-4">
          <div className="text-xs text-slate-300">
            <span className="font-mono tabular-nums font-semibold text-white">
              {selectedSummary.count}
            </span>{" "}
            item{selectedSummary.count > 1 ? "s" : ""} staged ·{" "}
            <span className="font-mono tabular-nums text-cyan-300 font-semibold">
              {formatBytes(selectedSummary.bytes)}
            </span>{" "}
            ready to free
          </div>
          <button
            type="button"
            onClick={onRemoveSelectedNodes}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Remove Selected</span>
          </button>
        </div>
      )}
    </div>
  );
}
