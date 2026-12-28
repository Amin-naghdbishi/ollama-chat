import { AppSettings, ChatMessage, Conversation } from "../../types";
import {
  DEFAULT_PRESERVE_RECENT_USER_TURNS,
  calculateBudget,
  formatSummaryForPrompt,
  resolveEffectiveSystemPrompt,
  resolveThinkingEnabled,
} from "./budget";
import {
  estimateAttachmentTokens,
  estimateMessageTokens,
  estimateSystemTokens,
  estimateTextTokens,
  formatAttachmentBlock,
  getCachedCalibration,
} from "./tokens";
import {
  BuildContextOptions,
  BuildContextResult,
  BuiltChatMessage,
  ContextAssemblyItem,
  ContextBreakdown,
  ContextItemKind,
  ContextWarning,
} from "./types";

export const ASSEMBLY_ORDER: ContextItemKind[] = [
  "system",
  "pinned",
  "summary",
  "retrieved",
  "recent",
  "new_message",
];

function previewText(text: string, maxLen = 120): string {
  const compact = (text || "").replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen)}…`;
}

function buildMessageContent(msg: ChatMessage): string {
  let content = msg.content || "";
  if (msg.attachments && msg.attachments.length > 0) {
    const textFiles = msg.attachments.filter((a) => !a.isImage && a.textContent);
    if (textFiles.length > 0) {
      const formatted = textFiles.map(formatAttachmentBlock).join("\n\n");
      content = content ? `${content}\n\n${formatted}` : formatted;
    }
  }
  return content;
}

function collectImages(msg: ChatMessage): string[] {
  return (msg.attachments || [])
    .filter((a) => a.isImage && a.base64Data)
    .map((a) => a.base64Data!);
}

interface ConversationTurn {
  id: string;
  messages: ChatMessage[];
  hasUser: boolean;
}

/**
 * Groups messages into user-boundary turns so history pruning never splits a user prompt
 * from its matching assistant reply.
 */
function groupIntoTurns(messages: ChatMessage[]): ConversationTurn[] {
  const turns: ConversationTurn[] = [];
  let current: ChatMessage[] = [];

  for (const msg of messages) {
    if (msg.role === "user" && current.length > 0) {
      turns.push({
        id: `turn-${current[0].id}`,
        messages: current,
        hasUser: current.some((m) => m.role === "user"),
      });
      current = [msg];
    } else {
      current.push(msg);
    }
  }

  if (current.length > 0) {
    turns.push({
      id: `turn-${current[0].id}`,
      messages: current,
      hasUser: current.some((m) => m.role === "user"),
    });
  }

  return turns;
}

function formatPinnedMessage(msg: ChatMessage): string {
  const roleLabel = msg.role === "user" ? "User" : msg.role === "assistant" ? "Assistant" : "System";
  return `[PINNED ${roleLabel} | id:${msg.id}]\n${buildMessageContent(msg)}`;
}

/**
 * Single authoritative context planner used by every send, continue, regenerate, and edit path.
 *
 * Assembly order (strict, deterministic, prefix-stable):
 *   1. system prompt (merged with 2-4 into ONE system message)
 *   2. pinned items
 *   3. rolling summary (replaces all covered message IDs!)
 *   4. retrieved snippets
 *   5. recent turns (cut only at user turn boundaries)
 *   6. new message
 */
export function buildContext(
  conversation: Pick<Conversation, "id" | "title" | "messages" | "systemPrompt"> & {
    contextSettings?: BuildContextOptions["conversationSettings"];
  },
  newMessage: ChatMessage | null,
  model: string,
  settings: AppSettings,
  options: BuildContextOptions = {}
): BuildContextResult {
  const now = options.now ?? Date.now();
  const calibration = options.calibration ?? getCachedCalibration(model);
  const convSettings = options.conversationSettings ?? conversation.contextSettings;

  const thinkingEnabled = options.thinkingEnabled ?? resolveThinkingEnabled(settings, model);
  const requestedNumCtx = settings.numCtx || 4096;
  const lockedNumCtx = convSettings?.numCtx;
  const modelMaxCtx = options.modelMaxCtx ?? options.providerContextLength;

  const budget = calculateBudget({
    requestedNumCtx,
    lockedNumCtx,
    modelMaxCtx,
    thinkingEnabled,
    outputReserve: options.outputReserve ?? convSettings?.outputReserve ?? settings.contextOutputReserve,
    triggerThresholdPercent:
      options.triggerThresholdPercent ?? convSettings?.triggerThresholdPercent ?? settings.contextTriggerPercent,
    targetPercent:
      options.targetPercent ?? convSettings?.targetPercent ?? settings.contextTargetPercent,
  });

  const preserveRecentUserTurns = Math.max(
    0,
    options.preserveRecentUserTurns ??
      convSettings?.preserveRecentUserTurns ??
      settings.contextPreserveRecentTurns ??
      DEFAULT_PRESERVE_RECENT_USER_TURNS
  );

  const items: ContextAssemblyItem[] = [];
  const warnings: ContextWarning[] = [];
  const breakdown: ContextBreakdown = {
    system: 0,
    pinned: 0,
    summary: 0,
    retrieved: 0,
    recent: 0,
    attachments: 0,
    reserve: budget.outputReserve,
    safetyMargin: budget.safetyMargin,
    free: 0,
  };

  if (budget.wasClamped && budget.modelMaxCtx) {
    warnings.push({
      code: "clamped_to_model_max",
      severity: "warning",
      message: `Requested context (${budget.requestedNumCtx}) exceeds model limit (${budget.modelMaxCtx}); clamped to ${budget.numCtx}.`,
      messageFa: `اندازه کانتکست درخواستی (${budget.requestedNumCtx}) بیشتر از سقف مدل (${budget.modelMaxCtx}) است و به ${budget.numCtx} محدود شد.`,
    });
  }

  // Reserve budget for the new message FIRST so we never drop the user's active prompt.
  let newMessageTokens = 0;
  let newMessageAttachmentTokens = 0;
  if (newMessage) {
    newMessageTokens = estimateMessageTokens(newMessage, calibration, { includeAttachments: false });
    if (newMessage.attachments && newMessage.attachments.length > 0) {
      for (const att of newMessage.attachments) {
        const attTok = estimateAttachmentTokens(att, calibration);
        newMessageAttachmentTokens += attTok;
      }
    }
  }
  const totalNewMessageTokens = newMessageTokens + newMessageAttachmentTokens;

  let remaining = budget.inputBudget;
  let isBlockedOverflow = false;
  let overflowMessage: string | undefined;
  let overflowMessageFa: string | undefined;

  // Check if new message alone exceeds the entire input budget (never silently truncate!)
  if (newMessage && totalNewMessageTokens > budget.inputBudget) {
    isBlockedOverflow = true;
    overflowMessage = `This message (${totalNewMessageTokens} est. tokens) exceeds the available input budget (${budget.inputBudget} tokens out of ${budget.numCtx}). Split the message, remove large attachments, or increase num_ctx.`;
    overflowMessageFa = `این پیام (حدود ${totalNewMessageTokens} توکن) از بودجه ورودی مدل (${budget.inputBudget} توکن از ${budget.numCtx}) بزرگ‌تر است. پیام را تقسیم کنید، فایل‌های بزرگ را حذف کنید یا اندازه کانتکست (num_ctx) را افزایش دهید.`;
    warnings.push({
      code: "new_message_too_large",
      severity: "error",
      message: overflowMessage,
      messageFa: overflowMessageFa,
      itemId: newMessage.id,
    });
  }

  const systemParts: string[] = [];
  let hasSystemWrapper = false;
  const reserveSystemWrapperIfNeeded = (): number => {
    if (hasSystemWrapper) return 0;
    return 10;
  };

  // Helper to charge system-merged text precisely
  const currentSystemText = () => systemParts.join("\n\n");
  const extraTokensToAppend = (block: string): number => {
    const prevText = currentSystemText();
    const prevTokens = prevText ? estimateSystemTokens(prevText, calibration) : 0;
    const nextText = prevText ? `${prevText}\n\n${block}` : block;
    const nextTokens = estimateSystemTokens(nextText, calibration);
    return Math.max(0, nextTokens - prevTokens);
  };

  // Budget reserved for the new message while selecting system/history items
  const availableBeforeNewMessage = isBlockedOverflow ? 0 : Math.max(0, budget.inputBudget - totalNewMessageTokens);
  remaining = availableBeforeNewMessage;

  // ------------------------------------------------------------------
  // 1. EFFECTIVE SYSTEM PROMPT (never replaced by a generic prompt!)
  // ------------------------------------------------------------------
  const { prompt: userSystemPrompt, source: systemPromptSource } = resolveEffectiveSystemPrompt(
    conversation,
    model,
    settings
  );

  if (userSystemPrompt) {
    const sysCost = extraTokensToAppend(userSystemPrompt);
    if (sysCost <= remaining) {
      systemParts.push(userSystemPrompt);
      hasSystemWrapper = true;
      remaining -= sysCost;
      breakdown.system += sysCost;
      items.push({
        id: `system-${systemPromptSource}`,
        kind: "system",
        label:
          systemPromptSource === "conversation"
            ? "Conversation system prompt"
            : systemPromptSource === "model"
            ? "Model system prompt"
            : "Global system prompt",
        role: "system",
        sourceMessageIds: [],
        tokens: sysCost,
        isEstimate: true,
        included: true,
        reason: `Active ${systemPromptSource} system prompt`,
        preview: previewText(userSystemPrompt),
      });

      if (sysCost > budget.inputBudget * 0.35 && budget.inputBudget > 0) {
        warnings.push({
          code: "system_prompt_large",
          severity: "warning",
          message: `System prompt uses ${Math.round((sysCost / budget.inputBudget) * 100)}% of input budget.`,
          messageFa: `پرامپت سیستم ${Math.round((sysCost / budget.inputBudget) * 100)}٪ از بودجه ورودی را مصرف می‌کند.`,
          itemId: `system-${systemPromptSource}`,
        });
      }
    } else {
      items.push({
        id: `system-${systemPromptSource}`,
        kind: "system",
        label: `${systemPromptSource} system prompt`,
        role: "system",
        sourceMessageIds: [],
        tokens: sysCost,
        isEstimate: true,
        included: false,
        reason: `Exceeds remaining input budget (${sysCost} > ${remaining} tokens)`,
        preview: previewText(userSystemPrompt),
      });
      warnings.push({
        code: "over_budget",
        severity: "error",
        message: `System prompt (${sysCost} tokens) does not fit inside input budget (${budget.inputBudget}).`,
        messageFa: `پرامپت سیستم (${sysCost} توکن) در بودجه ورودی (${budget.inputBudget}) جا نمی‌شود.`,
        itemId: `system-${systemPromptSource}`,
      });
    }
  }

  // Build lookup sets for pins, exclusions, and summary coverage
  const pinnedIdSet = new Set(options.pinnedMessageIds || []);
  const excludedIdSet = new Set(options.excludedMessageIds || []);
  const summary = options.summary || null;
  const coveredIdSet = new Set<string>(summary ? summary.coveredMessageIds : []);

  // Exclude the new message itself from history if it already exists in conversation.messages
  const historyMessages = conversation.messages.filter((m) => !newMessage || m.id !== newMessage.id);

  // ------------------------------------------------------------------
  // 2. PINNED ITEMS (notes + pinned messages)
  // ------------------------------------------------------------------
  let pinnedItemCount = 0;
  let pinnedOverflowed = false;

  const pinnedNotes = options.pinnedNotes || [];
  for (const note of pinnedNotes) {
    pinnedItemCount++;
    const block = note.label ? `[PINNED: ${note.label}]\n${note.text.trim()}` : `[PINNED]\n${note.text.trim()}`;
    const cost = extraTokensToAppend(block);

    if (cost <= remaining) {
      systemParts.push(block);
      hasSystemWrapper = true;
      remaining -= cost;
      breakdown.pinned += cost;
      items.push({
        id: `pinned-note-${note.id}`,
        kind: "pinned",
        label: note.label || "Pinned note",
        sourceMessageIds: note.sourceMessageIds || [],
        tokens: cost,
        isEstimate: true,
        included: true,
        isPinned: true,
        reason: "Pinned by user",
        preview: previewText(note.text),
      });
    } else {
      pinnedOverflowed = true;
      items.push({
        id: `pinned-note-${note.id}`,
        kind: "pinned",
        label: note.label || "Pinned note",
        sourceMessageIds: note.sourceMessageIds || [],
        tokens: cost,
        isEstimate: true,
        included: false,
        isPinned: true,
        reason: `Pinned item exceeds remaining budget (${cost} > ${remaining} tokens)`,
        preview: previewText(note.text),
      });
    }
  }

  for (const msg of historyMessages) {
    if (!pinnedIdSet.has(msg.id)) continue;
    if (excludedIdSet.has(msg.id)) continue;

    pinnedItemCount++;
    const block = formatPinnedMessage(msg);
    const cost = extraTokensToAppend(block);

    if (cost <= remaining) {
      systemParts.push(block);
      hasSystemWrapper = true;
      remaining -= cost;
      breakdown.pinned += cost;
      items.push({
        id: `pinned-msg-${msg.id}`,
        kind: "pinned",
        label: `Pinned ${msg.role} message`,
        role: msg.role,
        sourceMessageIds: [msg.id],
        tokens: cost,
        isEstimate: true,
        included: true,
        isPinned: true,
        reason: "Pinned message always injected when it fits",
        preview: previewText(msg.content),
      });
    } else {
      pinnedOverflowed = true;
      items.push({
        id: `pinned-msg-${msg.id}`,
        kind: "pinned",
        label: `Pinned ${msg.role} message`,
        role: msg.role,
        sourceMessageIds: [msg.id],
        tokens: cost,
        isEstimate: true,
        included: false,
        isPinned: true,
        reason: `Pinned item exceeds remaining budget (${cost} > ${remaining} tokens)`,
        preview: previewText(msg.content),
      });
    }
  }

  if (pinnedOverflowed) {
    warnings.push({
      code: "pinned_exceeds_budget",
      severity: "error",
      message: "One or more pinned items exceed the available input budget and could not be sent.",
      messageFa: "یک یا چند مورد سنجاق‌شده از بودجه ورودی مدل بزرگ‌تر است و امکان ارسال آن وجود ندارد.",
    });
  }

  // ------------------------------------------------------------------
  // 3. ROLLING SUMMARY (replaces covered message IDs!)
  // ------------------------------------------------------------------
  let hasSummary = false;
  const coveredMessageIdsReplaced: string[] = [];

  const summaryHasContent = Boolean(
    summary &&
      (summary.coveredMessageIds.length > 0 ||
        summary.goal?.trim() ||
        summary.decisions.length > 0 ||
        summary.facts.length > 0 ||
        summary.constraints.length > 0 ||
        summary.openTasks.length > 0 ||
        summary.artifacts.length > 0)
  );

  if (summary && summaryHasContent) {
    const summaryBlock = formatSummaryForPrompt(summary);
    const summaryCost = extraTokensToAppend(summaryBlock);

    if (summaryCost <= remaining) {
      systemParts.push(summaryBlock);
      hasSystemWrapper = true;
      hasSummary = true;
      remaining -= summaryCost;
      breakdown.summary += summaryCost;
      items.push({
        id: `summary-v${summary.version}`,
        kind: "summary",
        label: `Rolling summary v${summary.version}`,
        sourceMessageIds: [...summary.coveredMessageIds],
        tokens: summaryCost,
        isEstimate: true,
        included: true,
        reason:
          summary.coveredMessageIds.length > 0
            ? `Replaces ${summary.coveredMessageIds.length} older message(s)`
            : "Seeded / user-authored summary",
        preview: previewText(summary.goal || summaryBlock),
      });
    } else {
      // Do NOT silently drop covered messages if the summary itself cannot fit
      coveredIdSet.clear();
      items.push({
        id: `summary-v${summary.version}`,
        kind: "summary",
        label: `Rolling summary v${summary.version}`,
        sourceMessageIds: [...summary.coveredMessageIds],
        tokens: summaryCost,
        isEstimate: true,
        included: false,
        reason: `Summary exceeds remaining budget (${summaryCost} > ${remaining} tokens); falling back to recent turns`,
        preview: previewText(summary.goal || summaryBlock),
      });
      warnings.push({
        code: "summary_exceeds_budget",
        severity: "warning",
        message: `Rolling summary (${summaryCost} tokens) does not fit in remaining budget (${remaining}).`,
        messageFa: `خلاصه گفتگو (${summaryCost} توکن) در بودجه باقی‌مانده (${remaining}) جا نمی‌شود.`,
      });
    }
  }

  // ------------------------------------------------------------------
  // 4. RETRIEVED SNIPPETS
  // ------------------------------------------------------------------
  let retrievedCount = 0;
  const retrievedSnippets = options.retrievedSnippets || [];

  for (const snippet of retrievedSnippets) {
    const snippetBlock = `[RETRIEVED | ${snippet.sourceLabel}]\n${snippet.text.trim()}`;
    const snippetCost = extraTokensToAppend(snippetBlock);

    if (snippetCost <= remaining) {
      systemParts.push(snippetBlock);
      hasSystemWrapper = true;
      remaining -= snippetCost;
      breakdown.retrieved += snippetCost;
      retrievedCount++;
      items.push({
        id: `retrieved-${snippet.id}`,
        kind: "retrieved",
        label: snippet.sourceLabel,
        sourceMessageIds: snippet.sourceMessageIds || [],
        tokens: snippetCost,
        isEstimate: true,
        included: true,
        reason:
          typeof snippet.score === "number"
            ? `Retrieved snippet (score ${(snippet.score * 100).toFixed(0)}%)`
            : "Retrieved snippet",
        preview: previewText(snippet.text),
      });
    } else {
      items.push({
        id: `retrieved-${snippet.id}`,
        kind: "retrieved",
        label: snippet.sourceLabel,
        sourceMessageIds: snippet.sourceMessageIds || [],
        tokens: snippetCost,
        isEstimate: true,
        included: false,
        reason: `Insufficient remaining budget (${snippetCost} > ${remaining} tokens)`,
        preview: previewText(snippet.text),
      });
    }
  }

  // ------------------------------------------------------------------
  // 5. RECENT TURNS (group by user turn boundary; exclude covered/excluded/pinned)
  // ------------------------------------------------------------------
  let excludedItemCount = 0;
  const eligibleHistory: ChatMessage[] = [];

  for (const msg of historyMessages) {
    const textTokens = estimateMessageTokens(msg, calibration, { includeAttachments: false });
    const attTokens = (msg.attachments || []).reduce(
      (sum, att) => sum + estimateAttachmentTokens(att, calibration),
      0
    );
    const totalMsgTokens = textTokens + attTokens;

    if (excludedIdSet.has(msg.id)) {
      excludedItemCount++;
      items.push({
        id: `msg-${msg.id}`,
        kind: "recent",
        label: `${msg.role} message`,
        role: msg.role,
        sourceMessageIds: [msg.id],
        tokens: totalMsgTokens,
        isEstimate: true,
        included: false,
        isExcluded: true,
        reason: "Excluded by user",
        preview: previewText(msg.content),
      });
      continue;
    }

    if (pinnedIdSet.has(msg.id)) {
      // Already placed in the pinned prefix block above — do not duplicate in recent turns.
      continue;
    }

    if (hasSummary && coveredIdSet.has(msg.id)) {
      coveredMessageIdsReplaced.push(msg.id);
      items.push({
        id: `msg-${msg.id}`,
        kind: "recent",
        label: `${msg.role} message`,
        role: msg.role,
        sourceMessageIds: [msg.id],
        tokens: totalMsgTokens,
        isEstimate: true,
        included: false,
        reason: `Replaced by rolling summary v${summary!.version}`,
        preview: previewText(msg.content),
      });
      continue;
    }

    eligibleHistory.push(msg);
  }

  const turns = groupIntoTurns(eligibleHistory);
  const includedTurns: ConversationTurn[] = [];
  const droppedTurns: ConversationTurn[] = [];
  let recentTurnsTrimmed = false;

  // Walk backwards at turn boundaries. Never exceed remaining budget.
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i];
    const turnTokens = turn.messages.reduce((sum, m) => sum + estimateMessageTokens(m, calibration), 0);

    if (turnTokens <= remaining) {
      includedTurns.unshift(turn);
      remaining -= turnTokens;
    } else {
      droppedTurns.unshift(turn);
      recentTurnsTrimmed = true;
      // Stop adding older turns once a turn doesn't fit to preserve chronological continuity
      for (let j = i - 1; j >= 0; j--) {
        droppedTurns.unshift(turns[j]);
      }
      break;
    }
  }

  for (const turn of droppedTurns) {
    for (const msg of turn.messages) {
      const textTokens = estimateMessageTokens(msg, calibration, { includeAttachments: false });
      const attTokens = (msg.attachments || []).reduce(
        (sum, att) => sum + estimateAttachmentTokens(att, calibration),
        0
      );
      const totalMsgTokens = textTokens + attTokens;
      const singleTooLarge = totalMsgTokens > budget.inputBudget;

      items.push({
        id: `msg-${msg.id}`,
        kind: "recent",
        label: `${msg.role} message`,
        role: msg.role,
        sourceMessageIds: [msg.id],
        tokens: totalMsgTokens,
        isEstimate: true,
        included: false,
        reason: singleTooLarge
          ? `Single message (${totalMsgTokens} tok) exceeds entire input budget (${budget.inputBudget} tok)`
          : "Excluded to fit input budget (turn boundary)",
        preview: previewText(msg.content),
      });

      if (singleTooLarge) {
        warnings.push({
          code: "single_message_too_large",
          severity: "warning",
          message: `Message ${msg.id} (${totalMsgTokens} est. tokens) is larger than the entire input budget (${budget.inputBudget}).`,
          messageFa: `پیام ${msg.id} (حدود ${totalMsgTokens} توکن) از کل بودجه ورودی (${budget.inputBudget}) بزرگ‌تر است.`,
          itemId: msg.id,
        });
      }
    }
  }

  const includedHistoryMessages: ChatMessage[] = [];
  for (const turn of includedTurns) {
    for (const msg of turn.messages) {
      includedHistoryMessages.push(msg);
      const textTokens = estimateMessageTokens(msg, calibration, { includeAttachments: false });
      breakdown.recent += textTokens;

      items.push({
        id: `msg-${msg.id}`,
        kind: "recent",
        label: `${msg.role} message`,
        role: msg.role,
        sourceMessageIds: [msg.id],
        tokens: textTokens,
        isEstimate: true,
        included: true,
        reason: "Recent turn within budget",
        preview: previewText(msg.content),
      });

      if (msg.attachments && msg.attachments.length > 0) {
        for (const att of msg.attachments) {
          const attTok = estimateAttachmentTokens(att, calibration);
          breakdown.attachments += attTok;
          items.push({
            id: `att-${msg.id}-${att.id}`,
            kind: "attachment",
            label: att.name,
            role: msg.role,
            sourceMessageIds: [msg.id],
            tokens: attTok,
            isEstimate: true,
            included: true,
            attachmentName: att.name,
            reason: att.isImage ? "Image attachment" : "Text/file attachment",
          });
        }
      }
    }
  }

  const includedUserTurnCount = includedHistoryMessages.filter((m) => m.role === "user").length;
  const totalUserTurnCount = eligibleHistory.filter((m) => m.role === "user").length;
  if (recentTurnsTrimmed && includedUserTurnCount < Math.min(preserveRecentUserTurns, totalUserTurnCount)) {
    warnings.push({
      code: "recent_turns_trimmed",
      severity: "warning",
      message: `Kept ${includedUserTurnCount} recent user turn(s) instead of ${preserveRecentUserTurns} to stay within input budget.`,
      messageFa: `برای رعایت بودجه ورودی، فقط ${includedUserTurnCount} نوبت اخیر کاربر (به‌جای ${preserveRecentUserTurns}) حفظ شد.`,
    });
  }

  // ------------------------------------------------------------------
  // 6. NEW MESSAGE
  // ------------------------------------------------------------------
  if (newMessage) {
    items.push({
      id: `new-${newMessage.id}`,
      kind: "new_message",
      label: "New message",
      role: newMessage.role,
      sourceMessageIds: [newMessage.id],
      tokens: newMessageTokens,
      isEstimate: true,
      included: !isBlockedOverflow,
      reason: isBlockedOverflow
        ? `Exceeds input budget (${totalNewMessageTokens} > ${budget.inputBudget} tokens)`
        : "Current user message",
      preview: previewText(newMessage.content),
    });

    if (!isBlockedOverflow) {
      breakdown.recent += newMessageTokens;
    }

    if (newMessage.attachments && newMessage.attachments.length > 0) {
      for (const att of newMessage.attachments) {
        const attTok = estimateAttachmentTokens(att, calibration);
        if (!isBlockedOverflow) {
          breakdown.attachments += attTok;
        }
        items.push({
          id: `att-${newMessage.id}-${att.id}`,
          kind: "attachment",
          label: att.name,
          role: newMessage.role,
          sourceMessageIds: [newMessage.id],
          tokens: attTok,
          isEstimate: true,
          included: !isBlockedOverflow,
          attachmentName: att.name,
          reason: isBlockedOverflow
            ? "New message exceeds input budget"
            : att.isImage
            ? "Image attachment"
            : "Text/file attachment",
        });
      }
    }
  }

  // ------------------------------------------------------------------
  // ASSEMBLE FINAL MESSAGES (1 merged system message + recent + new)
  // ------------------------------------------------------------------
  const finalSystemPrompt = currentSystemText();
  const builtMessages: BuiltChatMessage[] = [];
  const chatMessages: ChatMessage[] = [];

  if (finalSystemPrompt) {
    builtMessages.push({
      role: "system",
      content: finalSystemPrompt,
      sourceMessageIds: [],
    });
  }

  for (const msg of includedHistoryMessages) {
    const images = collectImages(msg);
    builtMessages.push({
      role: msg.role,
      content: buildMessageContent(msg),
      ...(images.length > 0 ? { images } : {}),
      sourceMessageIds: [msg.id],
      attachments: msg.attachments,
    });
    chatMessages.push(msg);
  }

  if (newMessage && !isBlockedOverflow) {
    const images = collectImages(newMessage);
    builtMessages.push({
      role: newMessage.role,
      content: buildMessageContent(newMessage),
      ...(images.length > 0 ? { images } : {}),
      sourceMessageIds: [newMessage.id],
      attachments: newMessage.attachments,
    });
    chatMessages.push(newMessage);
  }

  // Final accounting (guarantees breakdown matches exact used tokens)
  const unusedWrapper = reserveSystemWrapperIfNeeded();
  void unusedWrapper;

  const usedTokens =
    breakdown.system +
    breakdown.pinned +
    breakdown.summary +
    breakdown.retrieved +
    breakdown.recent +
    breakdown.attachments;

  const freeTokens = Math.max(0, budget.inputBudget - usedTokens);
  breakdown.free = freeTokens;

  const isOverBudget = usedTokens > budget.inputBudget || isBlockedOverflow;
  const utilizationPercent =
    budget.inputBudget > 0 ? Math.round((usedTokens / budget.inputBudget) * 100) : 100;
  const shouldCompact = usedTokens >= budget.triggerThresholdTokens && !isBlockedOverflow;

  if (shouldCompact && !warnings.some((w) => w.code === "near_threshold")) {
    warnings.push({
      code: "near_threshold",
      severity: "info",
      message: `Context usage (${utilizationPercent}%) reached the compaction threshold (${budget.triggerThresholdPercent}%).`,
      messageFa: `مصرف کانتکست (${utilizationPercent}٪) به آستانه فشرده‌سازی (${budget.triggerThresholdPercent}٪) رسیده است.`,
    });
  }

  if (isOverBudget && !isBlockedOverflow) {
    warnings.push({
      code: "over_budget",
      severity: "error",
      message: `Assembled context (${usedTokens} tokens) exceeds input budget (${budget.inputBudget} tokens).`,
      messageFa: `کانتکست اسمبل‌شده (${usedTokens} توکن) از بودجه ورودی (${budget.inputBudget} توکن) بیشتر است.`,
    });
  }

  return {
    messages: builtMessages,
    chatMessages,
    effectiveSystemPrompt: finalSystemPrompt,
    report: {
      items,
      budget,
      usedTokens,
      freeTokens,
      utilizationPercent,
      breakdown,
      systemPromptSource,
      effectiveSystemPrompt: finalSystemPrompt,
      assemblyOrder: [...ASSEMBLY_ORDER],
      coveredMessageIdsReplaced,
      pinnedItemCount,
      excludedItemCount,
      retrievedCount,
      hasSummary,
      isOverBudget,
      isBlockedOverflow,
      shouldCompact,
      overflowMessage,
      overflowMessageFa,
      warnings,
      calibration: {
        modelId: model,
        multiplier: calibration?.multiplier ?? 1.0,
        source: calibration && calibration.sampleCount > 0 ? "measured" : "estimated",
        sampleCount: calibration?.sampleCount ?? 0,
      },
      measuredPromptTokens: options.measuredPromptTokens,
      tokenSource: options.measuredPromptTokens !== undefined ? "measured" : "estimated",
      timestamp: now,
    },
  };
}
