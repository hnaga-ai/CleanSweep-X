import { useMemo, useState } from "react";
import {
  Search,
  Check,
  Copy,
  Trash2,
  Wand2,
  FileArchive,
  Film,
  Disc,
  FileText,
  Image as ImageIcon,
} from "lucide-react";
import type { FileKind, FinderFile } from "../types/system";
import { formatBytes, formatRelativeDays } from "../utils/format";

interface FileFinderViewProps {
  files: FinderFile[];
  onToggleFile: (id: string) => void;
  onSmartSelectDuplicates: () => void;
  onRemoveSelectedFiles: () => void;
  onExplainItem: (item: { name: string; path: string; sizeLabel: string; context: string }) => void;
}

const KIND_ICON: Record<FileKind, typeof FileText> = {
  archive: FileArchive,
  video: Film,
  dmg: Disc,
  document: FileText,
  image: ImageIcon,
};

const GB = 1024 * 1024 * 1024;

export function FileFinderView({
  files,
  onToggleFile,
  onSmartSelectDuplicates,
  onRemoveSelectedFiles,
  onExplainItem,
}: FileFinderViewProps) {
  const [mode, setMode] = useState<"large" | "duplicates">("large");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<FileKind | "all">("all");
  const [minSizeGb, setMinSizeGb] = useState<number>(0);

  const activeFiles = useMemo(() => files.filter((f) => !f.cleaned), [files]);

  const filteredLarge = useMemo(() => {
    return activeFiles
      .filter((f) => {
        if (kindFilter !== "all" && f.kind !== kindFilter) return false;
        if (minSizeGb > 0 && f.sizeBytes < minSizeGb * GB) return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          return f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a, b) => b.sizeBytes - a.sizeBytes);
  }, [activeFiles, kindFilter, minSizeGb, search]);

  const duplicateGroups = useMemo(() => {
    const map = new Map<string, FinderFile[]>();
    for (const f of activeFiles) {
      if (!f.checksumGroupId) continue;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!f.name.toLowerCase().includes(q) && !f.path.toLowerCase().includes(q)) continue;
      }
      const arr = map.get(f.checksumGroupId) ?? [];
      arr.push(f);
      map.set(f.checksumGroupId, arr);
    }
    return Array.from(map.entries()).filter(([, group]) => group.length > 1);
  }, [activeFiles, search]);

  const selectedFiles = activeFiles.filter((f) => f.selected);
  const selectedBytes = selectedFiles.reduce((s, f) => s + f.sizeBytes, 0);

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        {/* Segmented Mode Switch */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.05] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setMode("large")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mode === "large"
                ? "bg-amber-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Large & Old Files
          </button>
          <button
            type="button"
            onClick={() => setMode("duplicates")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mode === "duplicates"
                ? "bg-amber-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate Clusters ({duplicateGroups.length})</span>
          </button>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by filename or path..."
              className="pl-8 pr-3 py-1.5 w-56 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
            />
          </div>

          {mode === "large" ? (
            <>
              <select
                aria-label="Filter by file kind"
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as FileKind | "all")}
                className="px-2.5 py-1.5 rounded-lg bg-[#0E1525] border border-white/[0.08] text-xs text-slate-200 focus:outline-none focus:border-amber-400/60"
              >
                <option value="all">All Kinds</option>
                <option value="dmg">Installers (DMG / PKG)</option>
                <option value="video">4K Videos</option>
                <option value="archive">Archives & Weights</option>
                <option value="document">Documents</option>
                <option value="image">RAW Images</option>
              </select>

              <select
                aria-label="Minimum file size"
                value={minSizeGb}
                onChange={(e) => setMinSizeGb(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg bg-[#0E1525] border border-white/[0.08] text-xs text-slate-200 focus:outline-none focus:border-amber-400/60"
              >
                <option value={0}>Any Size</option>
                <option value={1}>&gt; 1 GB</option>
                <option value={5}>&gt; 5 GB</option>
              </select>
            </>
          ) : (
            <button
              type="button"
              onClick={onSmartSelectDuplicates}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/30 transition-colors cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Smart Select Redundant Copies</span>
            </button>
          )}
        </div>
      </div>

      {/* Main List */}
      <div className="flex-1 overflow-y-auto">
        {mode === "large" ? (
          filteredLarge.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm text-slate-300 mb-2">No matching files found.</p>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setKindFilter("all");
                  setMinSizeGb(0);
                }}
                className="text-xs text-amber-400 hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredLarge.map((file) => {
                const Icon = KIND_ICON[file.kind];
                return (
                  <div
                    key={file.id}
                    className="flex items-center justify-between gap-4 px-6 py-3 hover:bg-white/[0.025] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={file.selected}
                        aria-label={`Select ${file.name}`}
                        onClick={() => onToggleFile(file.id)}
                        className={`w-4.5 h-4.5 rounded flex items-center justify-center border shrink-0 cursor-pointer ${
                          file.selected
                            ? "bg-amber-500 border-amber-400 text-slate-950"
                            : "border-slate-600 hover:border-slate-400"
                        }`}
                      >
                        {file.selected && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </button>

                      <Icon className="w-4 h-4 text-slate-400 shrink-0" />

                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {file.name}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                          <span className="font-mono truncate">{file.path}</span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">
                            Opened {formatRelativeDays(file.lastAccessedDaysAgo)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onExplainItem({
                            name: file.name,
                            path: file.path,
                            sizeLabel: formatBytes(file.sizeBytes),
                            context: `Large file last opened ${formatRelativeDays(file.lastAccessedDaysAgo)}`,
                          })
                        }
                        className="text-xs text-violet-300 hover:text-violet-200 hover:underline cursor-pointer"
                      >
                        Explain
                      </button>
                      <span className="w-20 text-right font-mono tabular-nums text-sm font-medium text-slate-200">
                        {formatBytes(file.sizeBytes)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : duplicateGroups.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-400">
            No duplicate file clusters remaining.
          </div>
        ) : (
          <div className="p-6 space-y-6">
            {duplicateGroups.map(([groupId, items]) => {
              const unitSize = items[0].sizeBytes;
              return (
                <div
                  key={groupId}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.02] overflow-hidden"
                >
                  <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">
                      {items[0].name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {items.length} identical copies · {formatBytes(unitSize)} each
                    </span>
                  </div>
                  <div className="divide-y divide-white/[0.06]">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-white/[0.025]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={item.selected}
                            onClick={() => onToggleFile(item.id)}
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 cursor-pointer ${
                              item.selected
                                ? "bg-amber-500 border-amber-400 text-slate-950"
                                : "border-slate-600 hover:border-slate-400"
                            }`}
                          >
                            {item.selected && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs font-mono text-slate-300 truncate">
                              {item.path}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {item.isPrimaryCopy ? "Newest primary copy" : "Redundant duplicate"} · Opened{" "}
                              {formatRelativeDays(item.lastAccessedDaysAgo)}
                            </div>
                          </div>
                        </div>

                        <span className="font-mono tabular-nums text-xs text-slate-300 shrink-0">
                          {formatBytes(item.sizeBytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0B111E]/75 flex items-center justify-between gap-4">
        <div className="text-xs text-slate-400">
          <span className="font-mono tabular-nums text-slate-200 font-medium">
            {selectedFiles.length}
          </span>{" "}
          selected ·{" "}
          <span className="font-mono tabular-nums text-amber-300 font-medium">
            {formatBytes(selectedBytes)}
          </span>
        </div>

        <button
          type="button"
          disabled={selectedFiles.length === 0}
          onClick={onRemoveSelectedFiles}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Remove Selected</span>
        </button>
      </div>
    </div>
  );
}
