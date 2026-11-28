import { useRef, useState } from "react";
import {
  FolderOpen,
  Terminal,
  Copy,
  CheckCircle2,
  ClipboardPaste,
  Server,
  Laptop,
  AlertCircle,
  Loader2,
} from "lucide-react";
import type { EnvironmentInfo, HermesStatus } from "../types/system";
import {
  getReadOnlyMacSnapshotCommand,
  type RawMacSnapshotJson,
} from "../utils/localFolderScanner";

interface ConnectMacViewProps {
  env: EnvironmentInfo;
  hermesStatus: HermesStatus;
  scanning: boolean;
  scanProgressLabel: string;
  errorMsg: string | null;
  onScanBrowserPicker: () => void;
  onScanFileList: (files: FileList) => void;
  onImportSnapshotJson: (raw: RawMacSnapshotJson) => void;
  onScanNativeMac: () => void;
  onScanViaHermes: () => void;
  onLoadPreviewSample?: () => void;
  onCloseModal?: () => void;
}

export function ConnectMacView({
  env,
  hermesStatus,
  scanning,
  scanProgressLabel,
  errorMsg,
  onScanBrowserPicker,
  onScanFileList,
  onImportSnapshotJson,
  onScanNativeMac,
  onScanViaHermes,
  onLoadPreviewSample,
  onCloseModal,
}: ConnectMacViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonInput, setJsonInput] = useState("");
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const inspectCmd = getReadOnlyMacSnapshotCommand();

  const handleCopyCommand = () => {
    navigator.clipboard.writeText(inspectCmd).then(() => {
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 2000);
    });
  };

  const handlePasteFromClipboard = async () => {
    setParseError(null);
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setJsonInput(text);
        const parsed = JSON.parse(text) as RawMacSnapshotJson;
        onImportSnapshotJson(parsed);
      }
    } catch {
      setParseError(
        "Could not auto-read valid JSON from clipboard. Paste the Terminal output into the box below and click Load Snapshot.",
      );
    }
  };

  const handleLoadJson = () => {
    setParseError(null);
    try {
      const parsed = JSON.parse(jsonInput.trim()) as RawMacSnapshotJson;
      if (!parsed || typeof parsed !== "object") {
        throw new Error("Invalid JSON");
      }
      onImportSnapshotJson(parsed);
    } catch {
      setParseError(
        "The pasted text is not valid iMac JSON. Copy the Terminal command, run it in Terminal on your iMac, then paste the result.",
      );
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-white">
              Connect Your Real iMac
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              {env.isNativeMac
                ? "Running natively on macOS. Scan your iMac directly or pick a specific folder."
                : "In the cloud preview, CleanSweep X shows sample screens by default. Use any method below to inspect your real iMac, or install locally on your iMac to read real data automatically."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!env.isNativeMac && onLoadPreviewSample && (
              <button
                type="button"
                onClick={onLoadPreviewSample}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 border border-white/[0.08] cursor-pointer"
              >
                Load Preview Sample
              </button>
            )}
            {onCloseModal && (
              <button
                type="button"
                onClick={onCloseModal}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 border border-white/[0.08] cursor-pointer"
              >
                Back to Workspace
              </button>
            )}
          </div>
        </div>

        {(errorMsg || parseError) && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{parseError || errorMsg}</span>
          </div>
        )}

        {scanning && (
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100 flex items-center gap-3">
            <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
            <span>{scanProgressLabel || "Scanning real files..."}</span>
          </div>
        )}

        {/* Native macOS Banner if running locally on user's iMac */}
        {env.isNativeMac && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Laptop className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">
                  Running Locally on {env.hostname || "macOS"}
                </div>
                <p className="text-xs text-emerald-200/80 mt-0.5">
                  CleanSweep X detected macOS natively and can scan and clean your iMac directly.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={scanning}
              onClick={onScanNativeMac}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer disabled:opacity-50"
            >
              Scan This iMac Now
            </button>
          </div>
        )}

        {/* 3 Real Connection Paths */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Option 1: Direct Browser Folder Scan */}
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-cyan-400 text-xs font-medium">
                <FolderOpen className="w-4 h-4" />
                <span>Method 1 · Browser Local Folder Access</span>
              </div>
              <h2 className="font-display text-base font-semibold text-white">
                Scan a Real Folder on Your iMac
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Pick <code className="text-slate-200">Downloads</code>,{" "}
                <code className="text-slate-200">Documents</code>,{" "}
                <code className="text-slate-200">Movies</code>, or your home folder. Scans real
                sizes and SHA-256 duplicates locally in your browser without uploading files.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                disabled={scanning}
                onClick={onScanBrowserPicker}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors cursor-pointer disabled:opacity-50"
              >
                Choose Folder (Read / Delete)
              </button>

              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                {...({ webkitdirectory: "", directory: "", multiple: true } as Record<string, unknown>)}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onScanFileList(e.target.files);
                  }
                }}
              />
              <button
                type="button"
                disabled={scanning}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] text-slate-200 border border-white/[0.08] transition-colors cursor-pointer disabled:opacity-50"
              >
                Safari / Fallback Picker
              </button>
            </div>
          </div>

          {/* Option 3: Hermes-Agent Live iMac Sync */}
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-violet-400 text-xs font-medium">
                <Server className="w-4 h-4" />
                <span>Method 2 · Hermes-Agent Server API</span>
              </div>
              <h2 className="font-display text-base font-semibold text-white">
                Sync Live iMac via Hermes-Agent
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                {hermesStatus.reachable
                  ? `Connected to ${hermesStatus.hostLabel}. Ask Hermes-Agent to inspect your iMac hardware, disk capacity, caches, apps, and LaunchAgents.`
                  : "Run hermes gateway on your iMac and configure HERMES_API_URL & HERMES_API_KEY in Settings > Secrets for live two-way iMac inspection and cleanup."}
              </p>
            </div>

            <div className="pt-2 flex items-center justify-between gap-3">
              <span className="text-[11px] font-mono text-slate-400">
                {hermesStatus.reachable
                  ? `Online · ${hermesStatus.hostLabel}`
                  : hermesStatus.configured
                    ? `Unreachable (${hermesStatus.hostLabel})`
                    : "Gateway not configured"}
              </span>
              <button
                type="button"
                disabled={scanning || !hermesStatus.reachable}
                onClick={onScanViaHermes}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-violet-500 hover:bg-violet-400 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                Sync iMac via Hermes
              </button>
            </div>
          </div>
        </div>

        {/* Option 2: Full iMac Read-Only Terminal Snapshot */}
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-pink-400 text-xs font-medium">
                <Terminal className="w-4 h-4" />
                <span>Method 3 · Full iMac System Scan (All 5 Modules)</span>
              </div>
              <h2 className="font-display text-base font-semibold text-white mt-1">
                Inspect Entire iMac via Read-Only Terminal Command
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Browsers cannot read <code className="text-slate-200">~/Library/Caches</code>,{" "}
                <code className="text-slate-200">/Applications</code>, or{" "}
                <code className="text-slate-200">LaunchAgents</code> directly. Run this read-only
                built-in macOS command in Terminal on your iMac—it copies real disk stats to your
                clipboard.
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyCommand}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-pink-500/20 hover:bg-pink-500/30 text-pink-200 border border-pink-400/30 cursor-pointer shrink-0"
            >
              {copiedCmd ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied Command</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy iMac Scan Command</span>
                </>
              )}
            </button>
          </div>

          <pre className="rounded-lg bg-black/45 border border-white/[0.07] p-3 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-28">
            {inspectCmd}
          </pre>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="mac-json-input" className="text-xs font-medium text-slate-300">
                Paste iMac JSON output here:
              </label>
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste &amp; Load from Clipboard</span>
              </button>
            </div>

            <textarea
              id="mac-json-input"
              rows={3}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{"deviceName":"iMac","chip":"Apple M3","osVersion":"macOS 15.x",...}'
              className="w-full rounded-lg bg-black/35 border border-white/[0.08] p-3 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-pink-400/60"
            />

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!jsonInput.trim()}
                onClick={handleLoadJson}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-400 hover:to-rose-400 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Load Real iMac Snapshot
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
