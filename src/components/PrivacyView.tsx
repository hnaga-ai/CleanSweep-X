import { useMemo, useState } from "react";
import { Check, Globe, ShieldCheck, Trash2 } from "lucide-react";
import type { PrivacySource } from "../types/system";
import { formatBytes } from "../utils/format";

interface PrivacyViewProps {
  sources: PrivacySource[];
  onTogglePrivacyItem: (sourceId: string, itemId: string) => void;
  onSelectSafeCaches: () => void;
  onCleanSelectedPrivacy: () => void;
}

export function PrivacyView({
  sources,
  onTogglePrivacyItem,
  onSelectSafeCaches,
  onCleanSelectedPrivacy,
}: PrivacyViewProps) {
  const [selectedSourceId, setSelectedSourceId] = useState<string>(sources[0]?.id ?? "");

  const activeSource = useMemo(
    () => sources.find((s) => s.id === selectedSourceId) ?? sources[0],
    [sources, selectedSourceId],
  );

  const selectedItems = sources.flatMap((s) =>
    s.items.filter((i) => !i.cleaned && i.selected),
  );
  const selectedBytes = selectedItems.reduce((sum, i) => sum + i.sizeBytes, 0);

  return (
    <div className="h-full flex flex-col">
      {/* Top Bar */}
      <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-white">
            Browser & System Privacy
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Clear cached site data, tracking cookies, and recent history across browsers.
          </p>
        </div>

        <button
          type="button"
          onClick={onSelectSafeCaches}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/30 transition-colors cursor-pointer"
        >
          Select Caches Only
        </button>
      </div>

      {/* Split Panel */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Source List */}
        <div className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-white/[0.08] p-4 space-y-1">
          {sources.map((src) => {
            const liveItems = src.items.filter((i) => !i.cleaned);
            const srcBytes = liveItems.reduce((s, i) => s + i.sizeBytes, 0);
            const active = activeSource?.id === src.id;

            return (
              <button
                key={src.id}
                type="button"
                onClick={() => setSelectedSourceId(src.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer ${
                  active
                    ? "bg-emerald-500/15 text-emerald-100 border border-emerald-500/25 font-medium"
                    : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {src.kind === "Browser" ? (
                    <Globe className="w-3.5 h-3.5 shrink-0" style={{ color: src.accentColor }} />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                  )}
                  <span className="truncate">{src.name}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                  {srcBytes > 0 ? formatBytes(srcBytes) : "Clean"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Itemized Traces */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {sources.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-400">
              No browser caches loaded yet. Use Connect iMac → Terminal Snapshot, Hermes-Agent Sync, or run CleanSweep X locally on your iMac to inspect ~/Library/Caches.
            </div>
          ) : !activeSource || activeSource.items.every((i) => i.cleaned) ? (
            <div className="p-12 text-center text-sm text-slate-400">
              All traces for {activeSource?.name ?? "this source"} are clean.
            </div>
          ) : (
            activeSource.items
              .filter((item) => !item.cleaned)
              .map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-white/[0.025]"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={item.selected}
                      onClick={() => onTogglePrivacyItem(activeSource.id, item.id)}
                      className={`mt-0.5 w-4.5 h-4.5 rounded flex items-center justify-center border shrink-0 cursor-pointer ${
                        item.selected
                          ? "bg-emerald-500 border-emerald-400 text-slate-950"
                          : "border-slate-600 hover:border-slate-400"
                      }`}
                    >
                      {item.selected && <Check className="w-3 h-3 stroke-[2.5]" />}
                    </button>

                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100">
                        {item.label}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">{item.detail}</div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono tabular-nums text-sm font-medium text-slate-200">
                      {formatBytes(item.sizeBytes)}
                    </div>
                    <div className="font-mono tabular-nums text-[11px] text-slate-500">
                      {item.count.toLocaleString()} entries
                    </div>
                  </div>
                </div>
              ))
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0B111E]/75 flex items-center justify-between gap-4">
        <div className="text-xs text-slate-400">
          <span className="font-mono tabular-nums text-slate-200 font-medium">
            {selectedItems.length}
          </span>{" "}
          privacy categories selected ·{" "}
          <span className="font-mono tabular-nums text-emerald-300 font-medium">
            {formatBytes(selectedBytes)}
          </span>
        </div>

        <button
          type="button"
          disabled={selectedItems.length === 0}
          onClick={onCleanSelectedPrivacy}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Remove Traces</span>
        </button>
      </div>
    </div>
  );
}
