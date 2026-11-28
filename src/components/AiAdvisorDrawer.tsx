import { useEffect, useRef, useState } from "react";
import {
  X,
  Send,
  Bot,
  Server,
  Sparkles,
  CheckCircle2,
  Copy,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import type {
  AiEngine,
  AiExplanation,
  AiRecommendationPlan,
  ChatMessage,
  HermesStatus,
} from "../types/system";

interface AiAdvisorDrawerProps {
  open: boolean;
  onClose: () => void;
  activeEngine: AiEngine;
  onChangeEngine: (engine: AiEngine) => void;
  hermesStatus: HermesStatus;
  onRefreshHermes: () => void;
  messages: ChatMessage[];
  isBusy: boolean;
  onSendMessage: (prompt: string) => void;
  onApplyPlan: (messageId: string, plan: AiRecommendationPlan) => void;
  explainedItem: {
    name: string;
    path: string;
    sizeLabel: string;
    loading: boolean;
    result?: AiExplanation;
    error?: string;
  } | null;
  onDismissExplain: () => void;
}

const QUICK_PROMPTS: Record<AiEngine, string[]> = {
  gemini: [
    "Build a zero-risk cleanup plan right now",
    "Which startup agents waste the most RAM?",
    "Find redundant duplicates and old installers",
  ],
  hermes: [
    "Analyze my Mac disk snapshot and suggest safe shell cleanups",
    "Write a safe zsh command to clear Xcode DerivedData and Homebrew cache",
    "Which background launch agents should I inspect first?",
  ],
};

export function AiAdvisorDrawer({
  open,
  onClose,
  activeEngine,
  onChangeEngine,
  hermesStatus,
  onRefreshHermes,
  messages,
  isBusy,
  onSendMessage,
  onApplyPlan,
  explainedItem,
  onDismissExplain,
}: AiAdvisorDrawerProps) {
  const [input, setInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, explainedItem]);

  if (!open) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isBusy) return;
    const prompt = input.trim();
    setInput("");
    onSendMessage(prompt);
  };

  return (
    <aside
      aria-label="AI Advisor & Hermes-Agent Console"
      className="w-full sm:w-[410px] shrink-0 border-l border-white/[0.08] bg-[#0B111E]/92 backdrop-blur-2xl flex flex-col h-full"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-violet-400" />
          <span className="font-display text-sm font-semibold text-white">
            Smart AI & Hermes Console
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Console"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Engine Switcher */}
      <div className="px-4 py-3 border-b border-white/[0.08] space-y-2.5">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-white/[0.04] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => onChangeEngine("gemini")}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeEngine === "gemini"
                ? "bg-violet-500 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Gemini AI</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeEngine("hermes")}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeEngine === "hermes"
                ? "bg-cyan-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>Hermes-Agent</span>
          </button>
        </div>

        {/* Hermes Server Connection Status Card */}
        {activeEngine === "hermes" && (
          <div className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-3 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-200">
                {hermesStatus.reachable
                  ? `Connected · ${hermesStatus.hostLabel}`
                  : hermesStatus.configured
                    ? `Unreachable · ${hermesStatus.hostLabel}`
                    : "Hermes-Agent Gateway Not Configured"}
              </span>
              <button
                type="button"
                onClick={onRefreshHermes}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Probe</span>
              </button>
            </div>

            {hermesStatus.reachable ? (
              <div className="text-[11px] text-emerald-300 font-mono">
                POST /v1/chat/completions · Model: {hermesStatus.models[0] ?? "hermes-agent"}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 leading-relaxed space-y-1">
                <p>
                  Start your Hermes API server (<code className="text-slate-200">hermes gateway</code>{" "}
                  with <code className="text-slate-200">API_SERVER_ENABLED=true</code>) and set{" "}
                  <code className="text-slate-200">HERMES_API_URL</code> and{" "}
                  <code className="text-slate-200">HERMES_API_KEY</code> in{" "}
                  <strong className="text-slate-200">Settings &gt; Secrets</strong>.
                </p>
                {hermesStatus.message && (
                  <p className="text-amber-300/90">{hermesStatus.message}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inline Item Safety Explanation Card */}
      {explainedItem && (
        <div className="mx-4 mt-3 rounded-xl border border-violet-400/25 bg-violet-500/10 p-3 text-xs space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-medium text-white truncate">{explainedItem.name}</div>
              <div className="font-mono text-[11px] text-violet-200/70 truncate">
                {explainedItem.path} · {explainedItem.sizeLabel}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissExplain}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Dismiss explanation"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {explainedItem.loading ? (
            <div className="text-violet-200 animate-pulse">Analyzing path safety...</div>
          ) : explainedItem.error ? (
            <div className="text-rose-300 flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{explainedItem.error}</span>
            </div>
          ) : explainedItem.result ? (
            <div className="space-y-1.5 text-slate-200">
              <div className="font-semibold text-emerald-300">
                Verdict: {explainedItem.result.safetyVerdict}
              </div>
              <p className="text-slate-300 leading-relaxed">{explainedItem.result.purpose}</p>
              <p className="text-slate-400 leading-relaxed">{explainedItem.result.impact}</p>
            </div>
          ) : null}
        </div>
      )}

      {/* Messages Transcript */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="space-y-4 pt-2">
            <p className="text-xs text-slate-400 leading-relaxed">
              {activeEngine === "gemini"
                ? "Ask Gemini AI to inspect your current Mac snapshot, generate a one-click cleanup plan, or audit heavy launch agents."
                : "Send prompts directly to your connected Hermes-Agent server API (/v1/chat/completions) with live Mac disk context."}
            </p>
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-500">Suggested prompts</div>
              {QUICK_PROMPTS[activeEngine].map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onSendMessage(q)}
                  className="w-full text-left px-3 py-2 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] text-xs text-slate-200 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            const totalPlanTargets = msg.plan
              ? msg.plan.recommendedJunkIds.length +
                msg.plan.recommendedFinderIds.length +
                msg.plan.recommendedStartupDisableIds.length +
                msg.plan.recommendedPrivacyIds.length
              : 0;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
              >
                <div className="text-[11px] text-slate-500 mb-1 px-1">
                  {isUser
                    ? "You"
                    : msg.engine === "hermes"
                      ? "Hermes-Agent"
                      : "Gemini AI"}{" "}
                  · {msg.timestamp}
                </div>

                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    isUser
                      ? "bg-violet-500/25 border border-violet-400/30 text-slate-100"
                      : msg.error
                        ? "bg-rose-500/10 border border-rose-500/30 text-rose-200"
                        : "bg-white/[0.04] border border-white/[0.08] text-slate-200"
                  }`}
                >
                  {msg.error ? (
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{msg.error}</span>
                    </div>
                  ) : (
                    <>
                      {msg.content || (msg.streaming ? "Streaming response..." : "")}
                      {msg.streaming && (
                        <span className="inline-block w-1.5 h-3.5 bg-cyan-400 ml-1 align-middle animate-pulse" />
                      )}
                    </>
                  )}

                  {/* Copyable Shell Tip */}
                  {msg.plan?.shellTip && msg.plan.shellTip.trim() && (
                    <div className="mt-2.5 rounded-lg bg-black/40 border border-white/[0.08] p-2.5 font-mono text-[11px] text-cyan-200 flex items-center justify-between gap-2">
                      <span className="truncate">{msg.plan.shellTip}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.plan!.shellTip!, msg.id)}
                        className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
                        aria-label="Copy shell command"
                      >
                        {copiedId === msg.id ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}

                  {/* Interactive One-Click Plan Apply */}
                  {msg.plan && totalPlanTargets > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-3">
                      <span className="text-[11px] text-slate-400">
                        {totalPlanTargets} targeted action{totalPlanTargets > 1 ? "s" : ""}
                      </span>
                      <button
                        type="button"
                        disabled={msg.planApplied}
                        onClick={() => onApplyPlan(msg.id, msg.plan!)}
                        className={`px-3 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          msg.planApplied
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 cursor-default"
                            : "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                        }`}
                      >
                        {msg.planApplied ? "Applied to Workspace" : "Apply Recommended Plan"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Prompt Input */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-white/[0.08] bg-[#090E1A]/90 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isBusy}
          placeholder={
            activeEngine === "gemini"
              ? "Ask Gemini AI about your Mac..."
              : "Send task to Hermes-Agent..."
          }
          className="flex-1 px-3 py-2 rounded-lg bg-white/[0.05] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400/60"
        />
        <button
          type="submit"
          disabled={!input.trim() || isBusy}
          aria-label="Send prompt"
          className="p-2 rounded-lg bg-violet-500 hover:bg-violet-400 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
}
