import { useState } from "react";
import { X, Copy, CheckCircle2, Download, Server, Terminal } from "lucide-react";

interface CleanupScriptModalProps {
  open: boolean;
  title: string;
  summary: string;
  scriptText: string;
  hermesReachable: boolean;
  onClose: () => void;
  onRunViaHermes: (script: string) => void;
  onMarkCleaned: () => void;
}

export function CleanupScriptModal({
  open,
  title,
  summary,
  scriptText,
  hermesReachable,
  onClose,
  onRunViaHermes,
  onMarkCleaned,
}: CleanupScriptModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(scriptText).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const handleDownload = () => {
    const blob = new Blob([scriptText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cleansweep-imac.zsh";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-white/[0.1] bg-[#0D1424] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-4 h-4 text-pink-400" />
            <h2 className="font-display text-sm font-semibold text-white">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <p className="text-xs text-slate-300 leading-relaxed">{summary}</p>

          <pre className="rounded-xl bg-black/50 border border-white/[0.08] p-4 text-[11px] font-mono text-cyan-200 overflow-x-auto max-h-64">
            {scriptText}
          </pre>

          <div className="text-[11px] text-slate-400">
            Run in iMac Terminal with <code className="text-slate-200">zsh cleansweep-imac.zsh</code>{" "}
            (or paste directly into Terminal).
          </div>
        </div>

        <div className="px-5 py-4 border-t border-white/[0.08] bg-black/25 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] text-white border border-white/[0.08] cursor-pointer"
            >
              {copied ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Script</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] text-white border border-white/[0.08] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .zsh</span>
            </button>

            {hermesReachable && (
              <button
                type="button"
                onClick={() => onRunViaHermes(scriptText)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-500 hover:bg-violet-400 text-white cursor-pointer"
              >
                <Server className="w-3.5 h-3.5" />
                <span>Send to Hermes-Agent</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onMarkCleaned}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
          >
            Mark as Cleaned
          </button>
        </div>
      </div>
    </div>
  );
}
