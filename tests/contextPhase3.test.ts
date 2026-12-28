import {
  buildComposerContextMeter,
  buildContext,
  buildExactPayloadPreview,
  sanitizePayloadForPreview,
} from "../src/lib/context";
import { ContextSummaryData } from "../src/lib/context/types";
import { translations } from "../src/lib/i18n";
import { DEFAULT_SETTINGS } from "../src/lib/storage";
import { AppSettings } from "../src/types";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

console.log("--- Testing Phase 3 Context UI Helpers & Parity ---");

// 1. Payload image base64 sanitization
{
  const hugeB64 = "A".repeat(400);
  const dataUrl = `data:image/png;base64,${"B".repeat(400)}`;
  const raw = {
    model: "llava",
    messages: [
      {
        role: "user",
        content: "Describe this",
        images: [hugeB64],
      },
      {
        role: "user",
        content: [{ type: "image_url", image_url: { url: dataUrl } }],
      },
    ],
  };

  const sanitized = sanitizePayloadForPreview(raw);
  const serialized = JSON.stringify(sanitized);
  assert(!serialized.includes("AAAA"), "Raw base64 image string must be replaced in preview");
  assert(!serialized.includes("BBBB"), "Raw data URL image string must be replaced in preview");
  assert(serialized.includes("IMAGE_BASE64_OMITTED"), "Expected IMAGE_BASE64_OMITTED placeholder");
  assert(serialized.includes("IMAGE_DATA_URL_OMITTED"), "Expected IMAGE_DATA_URL_OMITTED placeholder");
  assert(raw.messages[0].images![0] === hugeB64, "sanitizePayloadForPreview must not mutate input");
  console.log("✓ [PASS] Payload base64 image sanitization");
}

// 2. Composer meter & exact payload preview parity with buildContext()
{
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    numCtx: 4096,
    enableGlobalSystemPrompt: true,
    globalSystemPrompt: "Be concise.",
  };

  const seededSummary: ContextSummaryData = {
    id: "sum-seed-v1",
    conversationId: "c-new",
    version: 1,
    coveredMessageIds: [],
    goal: "Continue refactoring auth middleware",
    decisions: [{ text: "Use strict cookie flags", sourceMessageIds: [] }],
    facts: [],
    constraints: [],
    openTasks: [{ text: "Verify CSRF check", sourceMessageIds: [] }],
    artifacts: [],
    userEdited: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const result = buildContext(
    {
      id: "c-new",
      title: "Branched Chat",
      systemPrompt: undefined,
      messages: [
        { id: "m1", role: "user", content: "Let's continue", timestamp: 1 },
      ],
    },
    null,
    "llama3.2",
    settings,
    { summary: seededSummary }
  );

  assert(result.report.hasSummary === true, "Seeded summary with empty coveredMessageIds must still be injected");
  assert(
    result.effectiveSystemPrompt.includes("Continue refactoring auth middleware"),
    "Seeded summary goal must appear in assembled system prompt"
  );

  const meter = buildComposerContextMeter(result.report);
  assert(meter !== null, "Meter should be built from report");
  assert(meter.usedTokens === result.report.usedTokens, "Meter usedTokens must match report exactly");
  assert(meter.inputBudget === result.report.budget.inputBudget, "Meter inputBudget must match report exactly");
  assert(meter.hasSummary === true, "Meter should reflect hasSummary");

  const payload = buildExactPayloadPreview(result, "llama3.2", { temperature: 0.7, topP: 0.9 });
  assert(payload.options.num_ctx === result.report.budget.numCtx, "Preview num_ctx must match report");
  assert(payload.options.num_predict === result.report.budget.outputReserve, "Preview num_predict must match report");
  assert(payload.messages.length === result.messages.length, "Preview message count must match buildContext output");
  console.log("✓ [PASS] Seeded summary injection, composer meter & payload preview parity");
}

// 3. EN/FA i18n parity for all Phase 3 keys
{
  const enKeys = Object.keys(translations.en).filter((k) => k.startsWith("ctx"));
  const faKeys = Object.keys(translations.fa).filter((k) => k.startsWith("ctx"));
  assert(enKeys.length >= 40, `Expected >= 40 Phase 3 EN i18n keys, found ${enKeys.length}`);
  for (const key of enKeys) {
    assert(faKeys.includes(key), `Missing Persian translation for key "${key}"`);
    const faVal = (translations.fa as Record<string, string>)[key];
    assert(Boolean(faVal && faVal.trim()), `Empty Persian translation for key "${key}"`);
  }
  console.log(`✓ [PASS] EN/FA i18n parity verified (${enKeys.length} ctx* keys)`);
}

console.log("All Phase 3 Context UI Helper tests passed successfully!\n");
