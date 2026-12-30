import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Edit3,
  EyeOff,
  History,
  Pin,
  PinOff,
  PlusCircle,
  RotateCcw,
  Save,
  X,
  Zap,
} from "lucide-react";
import { AppSettings, Conversation, OllamaModel } from "../../types";
import {
  BuildContextResult,
  ContextSummaryData,
  ConversationContextOverrides,
  ConversationContextSettings,
  SummaryEntry,
  Tier1CompactionResult,
} from "../../lib/context/types";
import { applyTier1Compaction } from "../../lib/context/summarizer";
import { buildExactPayloadPreview } from "../../lib/context/preview";
import { estimateTextTokens } from "../../lib/context/tokens";
import { Language, getTranslation } from "../../lib/i18n";

interface LiveContextPanelProps {
  conversation: Conversation | null;
  buildResult: BuildContextResult | null;
  summaryHistory: ContextSummaryData[];
  overrides: ConversationContextOverrides | null;
  selectedModel: string | null;
  models: OllamaModel[];
  settings: AppSettings;
  language: Language;
  isCompacting: boolean;
  onTogglePinMessage: (messageId: string) => void;
  onToggleExcludeMessage: (messageId: string) => void;
  onJumpToMessage: (messageId: string) => void;
  onSaveSummaryEdit: (updated: ContextSummaryData) => void;
  onRestoreSummaryVersion: (summaryId: string) => void;
  onCompactNow: () => Promise<void> | void;
  onCancelCompaction: () => void;
  onSaveConversationSettings: (next: ConversationContextSettings) => void;
  onNewChatWithSummary: (summary: ContextSummaryData) => void;
}

function entriesToText(entries: SummaryEntry[]): string {
  return (entries || []).map((e) => e.text).join("\n");
}

function textToEntries(text: string, fallbackIds: string[]): SummaryEntry[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean)
    .map((line) => ({ text: line, sourceMessageIds: fallbackIds }));
}

export const LiveContextPanel: React.FC<LiveContextPanelProps> = ({
  conversation,
  buildResult,
  summaryHistory,
  overrides,
  selectedModel,
  models,
  settings,
  language,
  isCompacting,
  onTogglePinMessage,
  onToggleExcludeMessage,
  onJumpToMessage,
  onSaveSummaryEdit,
  onRestoreSummaryVersion,
  onCompactNow,
  onCancelCompaction,
  onSaveConversationSettings,
  onNewChatWithSummary,
}) => {
  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(language, key);
  const isFa = language === "fa";

  const [copiedPayload, setCopiedPayload] = useState(false);
  const [showCompactPreview, setShowCompactPreview] = useState(false);
  const [editingSummary, setEditingSummary] = useState(false);
  const [draftGoal, setDraftGoal] = useState("");
  const [draftDecisions, setDraftDecisions] = useState("");
  const [draftFacts, setDraftFacts] = useState("");
  const [draftConstraints, setDraftConstraints] = useState("");
  const [draftOpenTasks, setDraftOpenTasks] = useState("");
  const [draftArtifacts, setDraftArtifacts] = useState("");
  const [showPayload, setShowPayload] = useState(false);

  const activeSummary = useMemo(
    () => summaryHistory.find((s) => !s.invalidated) || null,
    [summaryHistory]
  );

  const tier1Preview: Tier1CompactionResult | null = useMemo(() => {
    if (!conversation || !showCompactPreview) return null;
    const preserve =
      conversation.contextSettings?.preserveRecentUserTurns ??
      settings.contextPreserveRecentTurns ??
      4;
    return applyTier1Compaction(conversation.messages, { preserveRecentUserTurns: preserve });
  }, [conversation, settings.contextPreserveRecentTurns, showCompactPreview]);

  const compactPreviewStats = useMemo(() => {
    if (!conversation || !tier1Preview) return null;
    const preserve =
      conversation.contextSettings?.preserveRecentUserTurns ??
      settings.contextPreserveRecentTurns ??
      4;
    const coveredSet = new Set(activeSummary?.coveredMessageIds || []);
    let userCount = 0;
    let protectedStart = conversation.messages.length;
    for (let i = conversation.messages.length - 1; i >= 0; i--) {
      if (conversation.messages[i].role === "user") {
        userCount++;
        if (userCount >= preserve) {
          protectedStart = i;
          break;
        }
      }
    }
    const eligible = conversation.messages
      .slice(0, protectedStart)
      .filter((m) => !coveredSet.has(m.id));
    const beforeTokens = eligible.reduce((s, m) => s + estimateTextTokens(m.content || ""), 0);
    return {
      eligibleCount: eligible.length,
      beforeTokens,
      tier1Saved: tier1Preview.totalSavedTokensEstimate,
      tier1Replacements: tier1Preview.replacements.length,
    };
  }, [conversation, tier1Preview, activeSummary, settings.contextPreserveRecentTurns]);

  const payloadPreview = useMemo(() => {
    if (!buildResult) return null;
    return buildExactPayloadPreview(
      buildResult,
      selectedModel || conversation?.modelId || "ollama",
      { temperature: settings.temperature, topP: settings.topP }
    );
  }, [buildResult, selectedModel, conversation?.modelId, settings.temperature, settings.topP]);

  if (!conversation || !buildResult) {
    return (
      <div className="p-10 text-center text-[13.5px] text-[var(--text-2)]">
        {t("ctxNoActiveConv")}
      </div>
    );
  }

  const { report } = buildResult;
  const { budget, breakdown } = report;
  const totalCtx = Math.max(1, budget.numCtx);

  const segments = [
    { key: "system", label: t("ctxSystem"), value: breakdown.system, opacity: "opacity-100 bg-[var(--text-2)]" },
    { key: "pinned", label: t("ctxPinned"), value: breakdown.pinned, opacity: "opacity-100 bg-[var(--accent)]" },
    { key: "summary", label: t("ctxSummary"), value: breakdown.summary, opacity: "opacity-75 bg-[var(--success-token)]" },
    { key: "retrieved", label: t("ctxRetrieved"), value: breakdown.retrieved, opacity: "opacity-65 bg-[var(--text-2)]" },
    { key: "recent", label: t("ctxRecent"), value: breakdown.recent, opacity: "opacity-85 bg-[var(--accent)]/70" },
    { key: "attachments", label: t("ctxAttachments"), value: breakdown.attachments, opacity: "opacity-50 bg-[var(--text-2)]" },
    { key: "reserve", label: t("ctxReserve"), value: breakdown.reserve, opacity: "opacity-35 bg-[var(--warning-token)]" },
    { key: "safety", label: t("ctxSafetyMargin"), value: breakdown.safetyMargin, opacity: "opacity-35 bg-[var(--danger)]" },
    { key: "free", label: t("ctxFree"), value: breakdown.free, opacity: "bg-transparent" },
  ];

  const pinnedSet = new Set(overrides?.pinnedMessageIds || []);
  const excludedSet = new Set(overrides?.excludedMessageIds || []);

  const startEditSummary = () => {
    const base = activeSummary;
    setDraftGoal(base?.goal || "");
    setDraftDecisions(entriesToText(base?.decisions || []));
    setDraftFacts(entriesToText(base?.facts || []));
    setDraftConstraints(entriesToText(base?.constraints || []));
    setDraftOpenTasks(entriesToText(base?.openTasks || []));
    setDraftArtifacts(entriesToText(base?.artifacts || []));
    setEditingSummary(true);
  };

  const handleSaveSummary = () => {
    const baseIds = activeSummary?.coveredMessageIds || [];
    const nextVersion = (summaryHistory[0]?.version || 0) + 1;
    const saved: ContextSummaryData = {
      id: `sum-${conversation.id}-v${nextVersion}-edit`,
      conversationId: conversation.id,
      version: nextVersion,
      previousVersion: activeSummary?.version,
      coveredMessageIds: baseIds,
      coveredRange: activeSummary?.coveredRange,
      goal: draftGoal.trim(),
      decisions: textToEntries(draftDecisions, baseIds),
      facts: textToEntries(draftFacts, baseIds),
      constraints: textToEntries(draftConstraints, baseIds),
      openTasks: textToEntries(draftOpenTasks, baseIds),
      artifacts: textToEntries(draftArtifacts, baseIds),
      userEdited: true,
      invalidated: false,
      modelUsed: "user",
      createdAt: activeSummary?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    onSaveSummaryEdit(saved);
    setEditingSummary(false);
  };

  const handleCopyPayload = () => {
    if (!payloadPreview) return;
    navigator.clipboard.writeText(JSON.stringify(payloadPreview, null, 2));
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 1800);
  };

  const convSettings = conversation.contextSettings || {};

  return (
    <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-7 custom-scrollbar text-[var(--text)]">
      {/* 1. Token Budget */}
      <section className="space-y-3 pb-6 border-b border-[var(--border-subtle-token)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-[15px] font-medium text-[var(--text)]">{t("ctxBudgetTitle")}</h3>
            <p className="text-[12.5px] font-mono tabular-nums text-[var(--text-2)]">
              {report.usedTokens.toLocaleString()} {t("ctxUsedOf")} {budget.inputBudget.toLocaleString()} tok
              {" "}({report.utilizationPercent}% · {report.tokenSource === "measured" ? t("ctxMeasured") : t("ctxEstimated")})
              {" "}· num_ctx {budget.numCtx.toLocaleString()}
              {budget.wasClamped && budget.modelMaxCtx ? ` (max ${budget.modelMaxCtx.toLocaleString()})` : ""}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isCompacting ? (
              <button
                type="button"
                onClick={onCancelCompaction}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)] text-[13px] font-medium cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{t("ctxCancelCompaction")}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowCompactPreview((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--text)] text-[13px] font-medium cursor-pointer transition-colors"
              >
                <Zap className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{t("ctxCompactNow")}</span>
              </button>
            )}

            {activeSummary && (
              <button
                type="button"
                onClick={() => onNewChatWithSummary(activeSummary)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[var(--text-2)] hover:text-[var(--text)] text-[13px] cursor-pointer transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{t("ctxNewChatWithSummary")}</span>
              </button>
            )}
          </div>
        </div>

        <div className="w-full h-2 rounded-full bg-[var(--surface-raised)] overflow-hidden flex border border-[var(--border-subtle-token)]">
          {segments.map((seg) => {
            if (seg.value <= 0 || seg.key === "free") return null;
            const pct = (seg.value / totalCtx) * 100;
            return (
              <div
                key={seg.key}
                className={`${seg.opacity} h-full transition-all duration-200`}
                style={{ width: `${Math.max(pct, 0.5)}%` }}
                title={`${seg.label}: ${seg.value.toLocaleString()} tok`}
              />
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 text-[12px] font-mono tabular-nums text-[var(--text-2)]">
          {segments.map((seg) => (
            <div key={seg.key} className="flex items-center justify-between gap-2">
              <span className="truncate">{seg.label}</span>
              <span className="text-[var(--text)]">{seg.value.toLocaleString()}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Compaction Preview */}
      {showCompactPreview && compactPreviewStats && (
        <section className="p-4 rounded-[var(--radius-card)] bg-[var(--surface)] border border-[var(--border)] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-[13.5px] font-medium text-[var(--text)]">
              {t("ctxCompactPreviewTitle")}
            </h4>
            <button
              type="button"
              onClick={() => setShowCompactPreview(false)}
              className="text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>
          {compactPreviewStats.eligibleCount === 0 && compactPreviewStats.tier1Replacements === 0 ? (
            <p className="text-[13px] text-[var(--text-2)]">{t("ctxNoEligibleTurns")}</p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4 text-[12.5px] font-mono tabular-nums">
              <div className="flex flex-wrap gap-6">
                <div>
                  <span className="text-[var(--text-2)] block">{t("ctxBefore")}</span>
                  <span className="text-[var(--text)]">
                    {compactPreviewStats.eligibleCount} msgs · ~{compactPreviewStats.beforeTokens} tok
                  </span>
                </div>
                <div>
                  <span className="text-[var(--text-2)] block">{t("ctxAfter")}</span>
                  <span className="text-[var(--success-token)]">1 rolling summary</span>
                </div>
                <div>
                  <span className="text-[var(--text-2)] block">Tier 1</span>
                  <span className="text-[var(--text)]">
                    {compactPreviewStats.tier1Replacements} items (~{compactPreviewStats.tier1Saved} tok)
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={isCompacting}
                onClick={async () => {
                  await onCompactNow();
                  setShowCompactPreview(false);
                }}
                className="px-4 py-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] font-sans-ui text-[13px] font-medium hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {isCompacting ? t("ctxCompacting") : t("ctxCompactConfirm")}
              </button>
            </div>
          )}
        </section>
      )}

      {/* 3. Warnings */}
      {report.warnings.length > 0 && (
        <section className="space-y-2">
          <div className="text-[13px] font-medium text-[var(--text-2)] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-[var(--warning-token)]" strokeWidth={1.6} />
            <span>{t("ctxWarningsTitle")}</span>
          </div>
          {report.warnings.map((w, idx) => (
            <div
              key={`${w.code}-${idx}`}
              className={`px-3.5 py-2.5 rounded-[var(--radius-control)] text-[13px] border ${
                w.severity === "error"
                  ? "bg-[var(--danger-soft)] border-[var(--danger)]/35 text-[var(--danger)]"
                  : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-2)]"
              }`}
            >
              {isFa ? w.messageFa : w.message}
            </div>
          ))}
        </section>
      )}

      {/* 4. Rolling Summary */}
      <section className="space-y-3 pb-6 border-b border-[var(--border-subtle-token)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h4 className="text-[15px] font-medium text-[var(--text)]">{t("ctxSummaryEditor")}</h4>
            {activeSummary && (
              <span className="font-mono text-[12px] text-[var(--text-2)]">
                v{activeSummary.version} · {activeSummary.coveredMessageIds.length} msgs
              </span>
            )}
            {activeSummary?.userEdited && (
              <span className="text-[12px] text-[var(--warning-token)]">
                {t("ctxUserEditedBadge")}
              </span>
            )}
          </div>
          {!editingSummary ? (
            <button
              type="button"
              onClick={startEditSummary}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[12.5px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>{t("ctxEditSummary")}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSaveSummary}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{t("ctxSaveSummary")}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingSummary(false)}
                className="px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] text-[var(--text-3)] hover:text-[var(--text)] text-[12.5px] cursor-pointer"
              >
                {t("cancel")}
              </button>
            </div>
          )}
        </div>

        {editingSummary ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2 space-y-1">
              <span className="text-[12.5px] text-[var(--text-2)]">{t("ctxSummaryGoal")}</span>
              <input
                dir="auto"
                value={draftGoal}
                onChange={(e) => setDraftGoal(e.target.value)}
                className="w-full px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] text-[13.5px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
              />
            </label>
            {[
              { label: t("ctxSummaryDecisions"), val: draftDecisions, set: setDraftDecisions },
              { label: t("ctxSummaryFacts"), val: draftFacts, set: setDraftFacts },
              { label: t("ctxSummaryConstraints"), val: draftConstraints, set: setDraftConstraints },
              { label: t("ctxSummaryOpenTasks"), val: draftOpenTasks, set: setDraftOpenTasks },
              { label: t("ctxSummaryArtifacts"), val: draftArtifacts, set: setDraftArtifacts },
            ].map((field) => (
              <label key={field.label} className="space-y-1">
                <span className="text-[12.5px] text-[var(--text-2)]">{field.label}</span>
                <textarea
                  dir="auto"
                  rows={3}
                  value={field.val}
                  onChange={(e) => field.set(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] text-[12.5px] font-mono text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)] resize-y"
                />
              </label>
            ))}
          </div>
        ) : activeSummary ? (
          <div className="space-y-2.5 text-[13.5px] text-[var(--text-2)]">
            {activeSummary.goal && (
              <p dir="auto">
                <span className="text-[var(--text-2)]">{t("ctxSummaryGoal")}: </span>
                <span className="text-[var(--text)]">{activeSummary.goal}</span>
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              {[
                { label: t("ctxSummaryDecisions"), items: activeSummary.decisions },
                { label: t("ctxSummaryFacts"), items: activeSummary.facts },
                { label: t("ctxSummaryConstraints"), items: activeSummary.constraints },
                { label: t("ctxSummaryOpenTasks"), items: activeSummary.openTasks },
                { label: t("ctxSummaryArtifacts"), items: activeSummary.artifacts },
              ]
                .filter((g) => g.items.length > 0)
                .map((group) => (
                  <div key={group.label} className="space-y-1 pt-2 border-t border-[var(--border-subtle-token)]">
                    <div className="text-[12px] font-medium text-[var(--text-2)]">{group.label}</div>
                    {group.items.map((item, idx) => (
                      <div key={idx} dir="auto" className="leading-snug text-[var(--text)]">
                        • {item.text}
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-[var(--text-2)]">{t("ctxNoEligibleTurns")}</p>
        )}

        {summaryHistory.length > 0 && (
          <div className="pt-3 space-y-1.5">
            <div className="text-[12px] text-[var(--text-2)] flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>
                {t("ctxVersionHistory")} ({summaryHistory.length})
              </span>
            </div>
            <div className="divide-y divide-[var(--border-subtle-token)] max-h-36 overflow-y-auto custom-scrollbar">
              {summaryHistory.map((ver) => {
                const isActive = activeSummary?.id === ver.id;
                return (
                  <div key={ver.id} className="flex items-center justify-between gap-2 py-1.5 text-[12px] font-mono">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[var(--text)]">v{ver.version}</span>
                      <span className="text-[var(--text-2)] truncate">
                        {ver.coveredMessageIds.length} msgs · {ver.goal || "—"}
                      </span>
                      {ver.invalidated && <span className="text-[var(--danger)]">({t("ctxInvalidatedBadge")})</span>}
                    </div>
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onRestoreSummaryVersion(ver.id)}
                        className="text-[var(--accent)] hover:underline shrink-0 cursor-pointer"
                      >
                        {t("ctxUndoRestore")}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 5. Included / Excluded Items */}
      <section className="space-y-2 pb-6 border-b border-[var(--border-subtle-token)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[15px] font-medium text-[var(--text)]">
            {t("ctxItemsTitle")} ({report.items.length})
          </h4>
          <span className="text-[11.5px] font-mono text-[var(--text-2)]">
            {report.assemblyOrder.join(" → ")}
          </span>
        </div>

        <div className="divide-y divide-[var(--border-subtle-token)] max-h-80 overflow-y-auto custom-scrollbar">
          {report.items.map((item) => {
            const msgId = item.sourceMessageIds[0];
            const canTargetMsg = Boolean(msgId && (item.kind === "recent" || item.kind === "pinned"));
            const isPinned = msgId ? pinnedSet.has(msgId) : Boolean(item.isPinned);
            const isExcluded = msgId ? excludedSet.has(msgId) : Boolean(item.isExcluded);

            return (
              <div
                key={item.id}
                className={`py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  item.included ? "opacity-100" : "opacity-80"
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="font-mono text-[11.5px] text-[var(--text-2)]">{item.kind}</span>
                    <span dir="auto" className="font-medium text-[var(--text)] truncate">
                      {item.label}
                    </span>
                    <span className="font-mono text-[11.5px] tabular-nums text-[var(--text-2)]">
                      ~{item.tokens} tok
                    </span>
                    <span
                      className={`text-[11.5px] ${
                        item.included ? "text-[var(--success-token)]" : "text-[var(--warning-token)]"
                      }`}
                    >
                      {item.included ? t("ctxIncluded") : t("ctxExcluded")}
                    </span>
                  </div>
                  <div className="text-[12px] text-[var(--text-2)] truncate">{item.reason}</div>
                  {item.preview && (
                    <div dir="auto" className="text-[12px] text-[var(--text)] truncate">
                      {item.preview}
                    </div>
                  )}
                </div>

                {canTargetMsg && msgId && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTogglePinMessage(msgId)}
                      className={`p-1.5 rounded-[var(--radius-control)] transition-colors cursor-pointer ${
                        isPinned
                          ? "text-[var(--accent)] bg-[var(--accent-soft)]"
                          : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]"
                      }`}
                      title={isPinned ? t("unpinChat") : t("pinChat")}
                    >
                      {isPinned ? <PinOff className="w-3.5 h-3.5" strokeWidth={1.6} /> : <Pin className="w-3.5 h-3.5" strokeWidth={1.6} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleExcludeMessage(msgId)}
                      className={`p-1.5 rounded-[var(--radius-control)] transition-colors cursor-pointer ${
                        isExcluded
                          ? "text-[var(--success-token)] hover:bg-[var(--surface-hover)]"
                          : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]"
                      }`}
                      title={isExcluded ? t("ctxRestore") : t("ctxExclude")}
                    >
                      {isExcluded ? <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.6} /> : <EyeOff className="w-3.5 h-3.5" strokeWidth={1.6} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToMessage(msgId)}
                      className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
                      title={t("ctxJumpToMsg")}
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. Per-Conversation Settings */}
      <section className="space-y-3 pb-6 border-b border-[var(--border-subtle-token)]">
        <h4 className="text-[15px] font-medium text-[var(--text)]">{t("ctxConvSettings")}</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-[13px]">
          <label className="space-y-1">
            <span className="text-[12px] text-[var(--text-2)]">num_ctx</span>
            <input
              type="number"
              min={512}
              step={512}
              value={convSettings.numCtx ?? budget.numCtx}
              onChange={(e) =>
                onSaveConversationSettings({
                  ...convSettings,
                  numCtx: Math.max(512, parseInt(e.target.value, 10) || budget.numCtx),
                })
              }
              className="w-full px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] font-mono text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[12px] text-[var(--text-2)]">{t("ctxReserve")}</span>
            <input
              type="number"
              min={128}
              step={128}
              value={convSettings.outputReserve ?? budget.outputReserve}
              onChange={(e) =>
                onSaveConversationSettings({
                  ...convSettings,
                  outputReserve: Math.max(128, parseInt(e.target.value, 10) || budget.outputReserve),
                })
              }
              className="w-full px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] font-mono text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[12px] text-[var(--text-2)]">{t("preserveTurns")}</span>
            <input
              type="number"
              min={1}
              max={20}
              value={convSettings.preserveRecentUserTurns ?? settings.contextPreserveRecentTurns ?? 4}
              onChange={(e) =>
                onSaveConversationSettings({
                  ...convSettings,
                  preserveRecentUserTurns: Math.max(1, parseInt(e.target.value, 10) || 4),
                })
              }
              className="w-full px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] font-mono text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[12px] text-[var(--text-2)]">{t("triggerThreshold")} (%)</span>
            <input
              type="number"
              min={30}
              max={95}
              value={convSettings.triggerThresholdPercent ?? budget.triggerThresholdPercent}
              onChange={(e) =>
                onSaveConversationSettings({
                  ...convSettings,
                  triggerThresholdPercent: Math.min(95, Math.max(30, parseInt(e.target.value, 10) || 75)),
                })
              }
              className="w-full px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] font-mono text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
            />
          </label>

          <label className="space-y-1">
            <span className="text-[12px] text-[var(--text-2)]">{t("ctxSummarizerModel")}</span>
            <select
              value={convSettings.summarizerModel || ""}
              onChange={(e) =>
                onSaveConversationSettings({
                  ...convSettings,
                  summarizerModel: e.target.value || undefined,
                })
              }
              className="w-full px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] font-mono text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
            >
              <option value="" className="bg-[var(--surface-raised)] text-[var(--text)]">{t("ctxSameAsChatModel")}</option>
              {models.map((m) => (
                <option key={m.name} value={m.name} className="bg-[var(--surface-raised)] text-[var(--text)]">
                  {m.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[12px] text-[var(--text-2)]">{t("ctxEmbeddingModel")}</span>
            <select
              value={convSettings.embeddingModel || ""}
              onChange={(e) =>
                onSaveConversationSettings({
                  ...convSettings,
                  embeddingModel: e.target.value || undefined,
                })
              }
              className="w-full px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] font-mono text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
            >
              <option value="" className="bg-[var(--surface-raised)] text-[var(--text)]">{t("ctxKeywordFallbackOnly")}</option>
              {models.map((m) => (
                <option key={m.name} value={m.name} className="bg-[var(--surface-raised)] text-[var(--text)]">
                  {m.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={convSettings.autoCompact !== false}
              onChange={(e) =>
                onSaveConversationSettings({
                  ...convSettings,
                  autoCompact: e.target.checked,
                })
              }
              className="accent-[var(--accent)]"
            />
            <span className="text-[13px] text-[var(--text-2)]">{t("ctxAutoCompact")}</span>
          </label>

          <label className="flex items-center gap-2 pt-1 cursor-pointer sm:col-span-2">
            <input
              type="checkbox"
              checked={Boolean(convSettings.crossConversationRecall)}
              onChange={(e) =>
                onSaveConversationSettings({
                  ...convSettings,
                  crossConversationRecall: e.target.checked,
                })
              }
              className="accent-[var(--accent)]"
            />
            <span className="text-[13px] text-[var(--text-2)]">{t("ctxCrossConvRecall")}</span>
          </label>
        </div>
      </section>

      {/* 7. Payload Preview */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowPayload((v) => !v)}
            className="text-[14px] font-medium text-[var(--text)] hover:text-[var(--text-2)] cursor-pointer transition-colors"
          >
            {t("ctxPayloadPreview")} {showPayload ? "▾" : "▸"}
          </button>
          <button
            type="button"
            onClick={handleCopyPayload}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[12px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer transition-colors"
          >
            {copiedPayload ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--success-token)]" strokeWidth={1.8} />
                <span>{t("copied")}</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{t("ctxCopyPayload")}</span>
              </>
            )}
          </button>
        </div>

        {showPayload && payloadPreview && (
          <pre
            dir="ltr"
            className="force-ltr p-4 rounded-[var(--radius-card)] bg-[var(--code-bg)] border border-[var(--code-border)] text-[11.5px] font-mono text-[var(--code-text)] overflow-x-auto max-h-64 custom-scrollbar"
          >
            {JSON.stringify(payloadPreview, null, 2)}
          </pre>
        )}
      </section>
    </div>
  );
};
