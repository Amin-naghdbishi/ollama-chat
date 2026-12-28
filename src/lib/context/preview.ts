import { BuildContextResult, ContextBuildReport } from "./types";

/**
 * Replaces base64 image data with compact readable placeholders so exact payload previews
 * stay fast, inspectable, and clipboard-friendly.
 */
export function sanitizePayloadForPreview<T = any>(payload: T): T {
  const visit = (value: any): any => {
    if (value === null || value === undefined) return value;
    if (typeof value === "string") {
      if (value.startsWith("data:image/") && value.length > 160) {
        return `[IMAGE_DATA_URL_OMITTED: ${value.length} chars]`;
      }
      return value;
    }
    if (Array.isArray(value)) {
      return value.map(visit);
    }
    if (typeof value === "object") {
      const next: Record<string, any> = {};
      for (const [key, val] of Object.entries(value)) {
        if (key === "images" && Array.isArray(val)) {
          next[key] = val.map((img) =>
            typeof img === "string" && img.length > 80
              ? `[IMAGE_BASE64_OMITTED: ${img.length} chars]`
              : visit(img)
          );
        } else if (key === "base64Data" && typeof val === "string" && val.length > 80) {
          next[key] = `[IMAGE_BASE64_OMITTED: ${val.length} chars]`;
        } else if (key === "url" && typeof val === "string" && val.startsWith("data:image/") && val.length > 160) {
          next[key] = `[IMAGE_DATA_URL_OMITTED: ${val.length} chars]`;
        } else {
          next[key] = visit(val);
        }
      }
      return next;
    }
    return value;
  };

  return visit(payload);
}

/**
 * Builds a compact summary object for the ChatComposer context meter directly from buildContext().report.
 */
export function buildComposerContextMeter(report: ContextBuildReport | null | undefined) {
  if (!report) return null;
  return {
    usedTokens: report.usedTokens,
    inputBudget: report.budget.inputBudget,
    numCtx: report.budget.numCtx,
    utilizationPercent: report.utilizationPercent,
    shouldCompact: report.shouldCompact,
    isBlockedOverflow: report.isBlockedOverflow,
    tokenSource: report.tokenSource,
    hasSummary: report.hasSummary,
    warningCount: report.warnings.length,
  };
}

/**
 * Builds the exact copyable wire-shaped payload preview matching buildContext().messages.
 */
export function buildExactPayloadPreview(
  result: BuildContextResult,
  model: string,
  settings: { temperature: number; topP: number }
) {
  const raw = {
    model,
    stream: true,
    messages: result.messages.map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.images && m.images.length > 0 ? { images: m.images } : {}),
    })),
    options: {
      num_ctx: result.report.budget.numCtx,
      num_predict: result.report.budget.outputReserve,
      temperature: settings.temperature,
      top_p: settings.topP,
    },
  };
  return sanitizePayloadForPreview(raw);
}
