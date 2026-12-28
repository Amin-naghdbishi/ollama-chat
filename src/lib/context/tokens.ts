import { ChatMessage, FileAttachment } from "../../types";
import { ModelTokenCalibration } from "./types";

/**
 * Conservative characters-per-token ratios by script/content class.
 * These intentionally over-estimate slightly compared to naive 3.8–4.0 heuristics
 * so requests stay safely inside the model's context window before calibration.
 */
export const CHARS_PER_TOKEN = {
  latin: 3.5,
  persianArabic: 1.8,
  cjk: 1.2,
  code: 2.6,
  other: 2.2,
} as const;

export const MESSAGE_WRAPPER_TOKENS = 8;
export const SYSTEM_WRAPPER_TOKENS = 10;
export const ATTACHMENT_WRAPPER_TOKENS = 12;
export const IMAGE_TOKEN_ESTIMATE = 1024;

export const MIN_CALIBRATION_MULTIPLIER = 0.5;
export const MAX_CALIBRATION_MULTIPLIER = 2.5;
export const OUTLIER_LOW_RATIO = 0.45;
export const OUTLIER_HIGH_RATIO = 2.5;
export const CACHE_HIT_SUSPECT_RATIO = 0.65;
export const CALIBRATION_EMA_ALPHA = 0.25;

// In-memory calibration cache (persisted via IndexedDB in Phase 2)
const calibrationCache = new Map<string, ModelTokenCalibration>();

export interface ScriptBreakdown {
  latinChars: number;
  persianChars: number;
  codeChars: number;
  cjkChars: number;
  otherChars: number;
}

export interface TokenEstimateDetail {
  tokens: number;
  rawTokens: number;
  multiplier: number;
  isEstimate: true;
  breakdown: ScriptBreakdown;
}

function isPersianOrArabic(code: number): boolean {
  return (
    (code >= 0x0600 && code <= 0x06ff) || // Arabic / Persian
    (code >= 0x0750 && code <= 0x077f) || // Arabic Supplement
    (code >= 0x08a0 && code <= 0x08ff) || // Arabic Extended-A
    (code >= 0xfb50 && code <= 0xfdff) || // Arabic Presentation Forms-A
    (code >= 0xfe70 && code <= 0xfeff) || // Arabic Presentation Forms-B
    code === 0x200c || // ZWNJ (nim-fasele, very common in Persian)
    code === 0x200d // ZWJ
  );
}

function isCjk(code: number): boolean {
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3040 && code <= 0x30ff) ||
    (code >= 0xac00 && code <= 0xd7af)
  );
}

function isCodeLikeLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^(const|let|var|function|import|export|class|interface|type|return|def|from|async|await|if\s*\(|for\s*\(|while\s*\(|SELECT\s+|INSERT\s+|UPDATE\s+|CREATE\s+)/.test(trimmed)) {
    return true;
  }
  const symbolMatches = trimmed.match(/[{}();=<>\[\]|&`$\\]/g);
  const symbolRatio = symbolMatches ? symbolMatches.length / Math.max(1, trimmed.length) : 0;
  return symbolRatio >= 0.14 || (/^(\s{2,}|\t)\S/.test(line) && symbolMatches !== null && symbolMatches.length >= 2);
}

function isLatinAscii(code: number): boolean {
  return code >= 0x20 && code <= 0x7e;
}

function classifyText(text: string): ScriptBreakdown {
  const breakdown: ScriptBreakdown = {
    latinChars: 0,
    persianChars: 0,
    codeChars: 0,
    cjkChars: 0,
    otherChars: 0,
  };

  if (!text) return breakdown;

  let inCodeFence = false;
  const lines = text.split("\n");

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      inCodeFence = !inCodeFence;
      breakdown.codeChars += line.length + (li < lines.length - 1 ? 1 : 0);
      continue;
    }

    const lineIsCode = inCodeFence || isCodeLikeLine(line);
    const hasNewline = li < lines.length - 1;

    for (let i = 0; i < line.length; i++) {
      const code = line.charCodeAt(i);
      if (isPersianOrArabic(code)) {
        breakdown.persianChars++;
      } else if (isCjk(code)) {
        breakdown.cjkChars++;
      } else if (lineIsCode && isLatinAscii(code)) {
        breakdown.codeChars++;
      } else if (isLatinAscii(code) || code === 0x09 || code === 0x0d) {
        breakdown.latinChars++;
      } else {
        breakdown.otherChars++;
      }
    }

    if (hasNewline) {
      if (lineIsCode) breakdown.codeChars++;
      else breakdown.latinChars++;
    }
  }

  return breakdown;
}

export function getEffectiveMultiplier(calibration?: ModelTokenCalibration | null): number {
  if (!calibration || !Number.isFinite(calibration.multiplier) || calibration.multiplier <= 0) {
    return 1.0;
  }
  return Math.max(MIN_CALIBRATION_MULTIPLIER, Math.min(MAX_CALIBRATION_MULTIPLIER, calibration.multiplier));
}

export function estimateTextTokensDetailed(
  text: string,
  calibration?: ModelTokenCalibration | null
): TokenEstimateDetail {
  const breakdown = classifyText(text);
  const multiplier = getEffectiveMultiplier(calibration);

  if (!text) {
    return { tokens: 0, rawTokens: 0, multiplier, isEstimate: true, breakdown };
  }

  const rawTokens =
    breakdown.latinChars / CHARS_PER_TOKEN.latin +
    breakdown.persianChars / CHARS_PER_TOKEN.persianArabic +
    breakdown.codeChars / CHARS_PER_TOKEN.code +
    breakdown.cjkChars / CHARS_PER_TOKEN.cjk +
    breakdown.otherChars / CHARS_PER_TOKEN.other;

  const tokens = Math.max(1, Math.ceil(rawTokens * multiplier));

  return {
    tokens,
    rawTokens,
    multiplier,
    isEstimate: true,
    breakdown,
  };
}

export function estimateTextTokens(
  text: string,
  calibration?: ModelTokenCalibration | null
): number {
  return estimateTextTokensDetailed(text, calibration).tokens;
}

export function formatAttachmentBlock(attachment: FileAttachment): string {
  return `--- File: ${attachment.name} ---\n${attachment.textContent || ""}\n--- End File ---`;
}

export function estimateAttachmentTokens(
  attachment: FileAttachment,
  calibration?: ModelTokenCalibration | null
): number {
  if (attachment.isImage) {
    return IMAGE_TOKEN_ESTIMATE;
  }
  if (attachment.textContent) {
    return estimateTextTokens(formatAttachmentBlock(attachment), calibration) + ATTACHMENT_WRAPPER_TOKENS;
  }
  return 0;
}

export function estimateMessageTokens(
  msg: ChatMessage,
  calibration?: ModelTokenCalibration | null,
  options?: { includeAttachments?: boolean }
): number {
  const includeAttachments = options?.includeAttachments !== false;
  let total = MESSAGE_WRAPPER_TOKENS;

  if (msg.content) {
    total += estimateTextTokens(msg.content, calibration);
  }

  if (includeAttachments && msg.attachments && msg.attachments.length > 0) {
    for (const att of msg.attachments) {
      total += estimateAttachmentTokens(att, calibration);
    }
  }

  return Math.ceil(total);
}

export function estimateSystemTokens(
  systemText: string | undefined,
  calibration?: ModelTokenCalibration | null
): number {
  if (!systemText || !systemText.trim()) return 0;
  return estimateTextTokens(systemText.trim(), calibration) + SYSTEM_WRAPPER_TOKENS;
}

export function estimateTotalPromptTokens(
  messages: ChatMessage[],
  systemPrompt?: string,
  calibration?: ModelTokenCalibration | null
): number {
  let total = estimateSystemTokens(systemPrompt, calibration);
  for (const msg of messages) {
    total += estimateMessageTokens(msg, calibration);
  }
  return Math.ceil(total);
}

/**
 * Updates per-model calibration multiplier from an actual provider/Ollama `prompt_eval_count`.
 * Rejects outliers and likely prompt-cache partial evaluations so estimates never collapse.
 */
export function updateModelCalibration(
  prev: ModelTokenCalibration | null | undefined,
  observation: {
    modelId: string;
    estimatedPromptTokens: number;
    promptEvalCount: number;
    hasCachedPrefix?: boolean;
    now?: number;
  }
): { calibration: ModelTokenCalibration; accepted: boolean; reason: string } {
  const now = observation.now ?? Date.now();
  const base: ModelTokenCalibration = prev
    ? { ...prev }
    : {
        modelId: observation.modelId,
        multiplier: 1.0,
        sampleCount: 0,
        lastUpdatedAt: now,
        rejectedOutliers: 0,
      };

  const { estimatedPromptTokens, promptEvalCount, hasCachedPrefix } = observation;

  if (
    !Number.isFinite(promptEvalCount) ||
    !Number.isFinite(estimatedPromptTokens) ||
    promptEvalCount <= 0 ||
    estimatedPromptTokens <= 0
  ) {
    base.rejectedOutliers += 1;
    base.lastUpdatedAt = now;
    return { calibration: base, accepted: false, reason: "non_positive_or_invalid" };
  }

  // Compute ratio relative to the UNCALIBRATED baseline estimate
  const prevMultiplier = getEffectiveMultiplier(prev);
  const uncalibratedEstimate = estimatedPromptTokens / prevMultiplier;
  if (uncalibratedEstimate <= 0) {
    base.rejectedOutliers += 1;
    base.lastUpdatedAt = now;
    return { calibration: base, accepted: false, reason: "invalid_uncalibrated_estimate" };
  }

  // Guard against Ollama / KV-cache partial prompt_eval_count
  if (hasCachedPrefix && promptEvalCount < estimatedPromptTokens * CACHE_HIT_SUSPECT_RATIO) {
    base.rejectedOutliers += 1;
    base.lastUpdatedAt = now;
    return { calibration: base, accepted: false, reason: "suspected_prompt_cache_hit" };
  }

  const observedRatio = promptEvalCount / uncalibratedEstimate;

  if (observedRatio < OUTLIER_LOW_RATIO || observedRatio > OUTLIER_HIGH_RATIO) {
    base.rejectedOutliers += 1;
    base.lastUpdatedAt = now;
    return { calibration: base, accepted: false, reason: "outlier_ratio" };
  }

  const clampedObserved = Math.max(
    MIN_CALIBRATION_MULTIPLIER,
    Math.min(MAX_CALIBRATION_MULTIPLIER, observedRatio)
  );

  const nextMultiplier =
    base.sampleCount === 0
      ? clampedObserved
      : prevMultiplier * (1 - CALIBRATION_EMA_ALPHA) + clampedObserved * CALIBRATION_EMA_ALPHA;

  base.multiplier = Number(
    Math.max(MIN_CALIBRATION_MULTIPLIER, Math.min(MAX_CALIBRATION_MULTIPLIER, nextMultiplier)).toFixed(4)
  );
  base.sampleCount += 1;
  base.lastPromptEvalCount = promptEvalCount;
  base.lastEstimatedTokens = estimatedPromptTokens;
  base.lastUpdatedAt = now;

  return { calibration: base, accepted: true, reason: "accepted" };
}

export function getCachedCalibration(modelId: string): ModelTokenCalibration | null {
  return calibrationCache.get(modelId) || null;
}

export function setCachedCalibration(calibration: ModelTokenCalibration): void {
  calibrationCache.set(calibration.modelId, calibration);
}

export function recordModelTokenObservation(observation: {
  modelId: string;
  estimatedPromptTokens: number;
  promptEvalCount: number;
  hasCachedPrefix?: boolean;
}): { calibration: ModelTokenCalibration; accepted: boolean; reason: string } {
  const prev = calibrationCache.get(observation.modelId) || null;
  const result = updateModelCalibration(prev, observation);
  calibrationCache.set(observation.modelId, result.calibration);
  return result;
}

export function clearCalibrationCache(): void {
  calibrationCache.clear();
}
