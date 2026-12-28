import {
  ASSEMBLY_ORDER,
  IMAGE_TOKEN_ESTIMATE,
  MAX_CALIBRATION_MULTIPLIER,
  MIN_CALIBRATION_MULTIPLIER,
  buildContext,
  calculateBudget,
  clearCalibrationCache,
  computeDefaultOutputReserve,
  estimateAttachmentTokens,
  estimateTextTokens,
  extractModelMaxContext,
  isContextOverflowErrorMessage,
  parseOllamaVersion,
  resolveEffectiveSystemPrompt,
  supportsStrictContextFlags,
  updateModelCalibration,
} from "../src/lib/context";
import { ContextSummaryData, ModelTokenCalibration } from "../src/lib/context/types";
import {
  detectRecallIntent as detectRecallIntentCompressor,
  retrieveRelevantMemories,
} from "../src/lib/contextCompressor";
import { detectRecallIntent as detectRecallIntentEngine } from "../src/lib/retrievalEngine";
import { DEFAULT_SETTINGS } from "../src/lib/storage";
import { OllamaApi, OllamaApiError } from "../src/services/ollamaApi";
import { OpenAiApi, OpenAiApiError } from "../src/services/openaiApi";
import { AIProvider, AppSettings, ChatMessage, ContextMemoryItem, Conversation } from "../src/types";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function makeMsg(
  id: string,
  role: ChatMessage["role"],
  content: string,
  extra?: Partial<ChatMessage>
): ChatMessage {
  return {
    id,
    role,
    content,
    timestamp: Date.now(),
    ...extra,
  };
}

function makeSettings(overrides?: Partial<AppSettings>): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    endpoint: "http://127.0.0.1:11434",
    connectionMode: "direct",
    numCtx: 4096,
    temperature: 0.7,
    topP: 0.9,
    enableThinking: false,
    thinkingMode: "off",
    enableGlobalSystemPrompt: false,
    globalSystemPrompt: "",
    modelSystemPrompts: {},
    ...overrides,
  };
}

function makeSummary(coveredIds: string[], version = 1, goal = "Build a reliable context manager"): ContextSummaryData {
  return {
    id: `sum-${version}`,
    conversationId: "conv-1",
    version,
    coveredMessageIds: coveredIds,
    goal,
    decisions: [{ text: "Use SQLite-free IndexedDB storage", sourceMessageIds: coveredIds.slice(0, 1) }],
    facts: [{ text: "Target port is 3000", sourceMessageIds: coveredIds.slice(0, 2) }],
    constraints: [{ text: "No new dependencies", sourceMessageIds: coveredIds.slice(0, 1) }],
    openTasks: [{ text: "Implement Phase 2 summarizer", sourceMessageIds: coveredIds.slice(-1) }],
    artifacts: [{ text: "src/lib/context/planner.ts", sourceMessageIds: coveredIds.slice(-1) }],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function makeStreamResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "Content-Type": "application/json" } });
}

async function runTests() {
  clearCalibrationCache();
  console.log("--- Testing Phase 1 Context Engine ---");

  // 1. Script-aware conservative token estimation
  {
    const persian = "این یک متن نمونه به زبان فارسی با نیم‌فاصله است تا تخمین توکن‌ها دقیق‌تر و محافظه‌کارانه‌تر باشد.";
    const naivePersian = Math.ceil(persian.length / 3.8);
    const estPersian = estimateTextTokens(persian);
    assert(
      estPersian > naivePersian * 1.5,
      `Expected Persian token estimate (${estPersian}) to be significantly higher than naive length/3.8 (${naivePersian})`
    );

    const english = "This is a standard English prose sentence describing a distributed caching layer.";
    const code = "```ts\nconst calc = (items: number[]): number => items.reduce((a, b) => a + b, 0);\nexport { calc };\n```";
    const estEnglishPerChar = estimateTextTokens(english) / english.length;
    const estCodePerChar = estimateTextTokens(code) / code.length;
    assert(
      estCodePerChar > estEnglishPerChar,
      `Expected code density (${estCodePerChar.toFixed(3)}) > English prose density (${estEnglishPerChar.toFixed(3)})`
    );

    const imgTokens = estimateAttachmentTokens({
      id: "img-1",
      name: "diagram.png",
      size: 20480,
      type: "image/png",
      isImage: true,
      base64Data: "AAAA",
    });
    assert(imgTokens === IMAGE_TOKEN_ESTIMATE, `Expected image attachment estimate ${IMAGE_TOKEN_ESTIMATE}, got ${imgTokens}`);
    console.log("✓ [PASS] Script-aware & attachment token estimation");
  }

  // 2. Per-model calibration & outlier/cache-hit rejection
  {
    const invalid = updateModelCalibration(null, {
      modelId: "qwen2.5",
      estimatedPromptTokens: 100,
      promptEvalCount: 0,
    });
    assert(!invalid.accepted && invalid.reason === "non_positive_or_invalid", "Should reject zero prompt_eval_count");

    const cacheHit = updateModelCalibration(null, {
      modelId: "qwen2.5",
      estimatedPromptTokens: 1000,
      promptEvalCount: 150,
      hasCachedPrefix: true,
    });
    assert(!cacheHit.accepted && cacheHit.reason === "suspected_prompt_cache_hit", "Should reject suspected KV-cache hit");

    const lowOutlier = updateModelCalibration(null, {
      modelId: "qwen2.5",
      estimatedPromptTokens: 1000,
      promptEvalCount: 200,
      hasCachedPrefix: false,
    });
    assert(!lowOutlier.accepted && lowOutlier.reason === "outlier_ratio", "Should reject low outlier ratio");

    const highOutlier = updateModelCalibration(null, {
      modelId: "qwen2.5",
      estimatedPromptTokens: 1000,
      promptEvalCount: 3000,
      hasCachedPrefix: false,
    });
    assert(!highOutlier.accepted && highOutlier.reason === "outlier_ratio", "Should reject high outlier ratio");

    const normal1 = updateModelCalibration(null, {
      modelId: "qwen2.5",
      estimatedPromptTokens: 1000,
      promptEvalCount: 1200,
    });
    assert(normal1.accepted, "Normal observation should be accepted");
    assert(normal1.calibration.multiplier === 1.2, `Expected multiplier 1.2, got ${normal1.calibration.multiplier}`);
    assert(normal1.calibration.sampleCount === 1, "Sample count should be 1");

    const extremePrev: ModelTokenCalibration = {
      modelId: "qwen2.5",
      multiplier: 9.0,
      sampleCount: 5,
      lastUpdatedAt: Date.now(),
      rejectedOutliers: 0,
    };
    const normal2 = updateModelCalibration(extremePrev, {
      modelId: "qwen2.5",
      estimatedPromptTokens: 2500,
      promptEvalCount: 1000,
    });
    assert(
      normal2.calibration.multiplier >= MIN_CALIBRATION_MULTIPLIER &&
        normal2.calibration.multiplier <= MAX_CALIBRATION_MULTIPLIER,
      `Multiplier must stay clamped inside [${MIN_CALIBRATION_MULTIPLIER}, ${MAX_CALIBRATION_MULTIPLIER}]`
    );
    console.log("✓ [PASS] Per-model calibration & outlier/cache rejection");
  }

  // 3. Budget math, modelMaxCtx extraction, clamping, and lockedNumCtx stability
  {
    const offReserve = computeDefaultOutputReserve(8192, false);
    const onReserve = computeDefaultOutputReserve(8192, true);
    assert(offReserve === 2048, `Expected thinking-off reserve 2048 at 8192 ctx, got ${offReserve}`);
    assert(onReserve > offReserve, `Expected thinking-on reserve (${onReserve}) > thinking-off (${offReserve})`);

    assert(
      extractModelMaxContext({ model_info: { "llama.context_length": 32768 } } as any) === 32768,
      "Should extract *.context_length from model_info"
    );
    assert(
      extractModelMaxContext({ parameters: "num_ctx 16384\ntemperature 0.6" } as any) === 16384,
      "Should extract num_ctx from parameters"
    );
    assert(
      extractModelMaxContext({ modelfile: "FROM llama3\nPARAMETER num_ctx 12288" } as any) === 12288,
      "Should extract num_ctx from modelfile"
    );
    assert(
      extractModelMaxContext({ model_info: { "llama.context_length": 32768 } } as any, null, 65536) === 65536,
      "Provider context length should take precedence when provided"
    );

    const budget = calculateBudget({
      requestedNumCtx: 16384,
      modelMaxCtx: 8192,
      thinkingEnabled: false,
    });
    assert(budget.wasClamped === true, "Should mark wasClamped when requested > modelMaxCtx");
    assert(budget.numCtx === 8192, `Expected clamped numCtx 8192, got ${budget.numCtx}`);
    assert(budget.safetyMargin === Math.ceil(8192 * 0.05), "Safety margin should be 5%");
    assert(
      budget.inputBudget === budget.numCtx - budget.outputReserve - budget.safetyMargin,
      "inputBudget must equal numCtx - outputReserve - safetyMargin"
    );

    const lockedBudget = calculateBudget({
      requestedNumCtx: 32768,
      lockedNumCtx: 4096,
      thinkingEnabled: false,
    });
    assert(lockedBudget.numCtx === 4096, `lockedNumCtx must pin context size, got ${lockedBudget.numCtx}`);
    console.log("✓ [PASS] Budget math, clamping, and lockedNumCtx stability");
  }

  // 4. buildContext invariants across EN, FA, and code conversations + assembly order + prefix stability
  {
    const settings = makeSettings({
      numCtx: 2048,
      enableGlobalSystemPrompt: true,
      globalSystemPrompt: "Respond concisely in the user's language.",
    });

    const conv: Conversation = {
      id: "conv-multi",
      title: "Mixed",
      modelId: "llama3.2",
      createdAt: 1,
      updatedAt: 1,
      messages: [
        makeMsg("m1", "user", "Explain TypeScript generics " + "in real production code ".repeat(30)),
        makeMsg("m2", "assistant", "```ts\nfunction id<T>(x: T): T { return x; }\n```\n" + "Explanation line. ".repeat(40)),
        makeMsg("m3", "user", "حالا همین مفهوم را به فارسی با مثال توضیح بده. ".repeat(15)),
        makeMsg("m4", "assistant", "جنریک‌ها در تایپ‌اسکریپت به شما اجازه می‌دهند انواع داده را به‌صورت امن پارامتری کنید. ".repeat(15)),
        makeMsg("m5", "user", "Show a mapped type example."),
        makeMsg("m6", "assistant", "```ts\ntype ReadonlyMap<T> = { readonly [K in keyof T]: T[K] };\n```"),
      ],
    };

    const newMsg = makeMsg("m7", "user", "What about conditional types?");
    const res = buildContext(conv, newMsg, "llama3.2", settings, {
      pinnedNotes: [{ id: "n1", label: "Style", text: "Always include type annotations." }],
      summary: makeSummary(["m1", "m2"]),
      retrievedSnippets: [{ id: "r1", sourceLabel: "Past note", text: "Prefer strict: true in tsconfig.", sourceMessageIds: ["m1"] }],
    });

    assert(!res.report.isBlockedOverflow, "Normal message should not block");
    assert(res.report.usedTokens <= res.report.budget.inputBudget, "usedTokens must stay <= inputBudget");

    const b = res.report.breakdown;
    const sumBreakdown = b.system + b.pinned + b.summary + b.retrieved + b.recent + b.attachments;
    assert(sumBreakdown === res.report.usedTokens, `Breakdown sum (${sumBreakdown}) must equal usedTokens (${res.report.usedTokens})`);

    assert(
      JSON.stringify(res.report.assemblyOrder) === JSON.stringify(ASSEMBLY_ORDER),
      "Assembly order mismatch"
    );

    const sysMessages = res.messages.filter((m) => m.role === "system");
    assert(sysMessages.length === 1, `System-level blocks must merge into exactly 1 system message, got ${sysMessages.length}`);

    const sysText = sysMessages[0].content;
    const idxSys = sysText.indexOf("Respond concisely");
    const idxPin = sysText.indexOf("[PINNED: Style]");
    const idxSum = sysText.indexOf("[CONVERSATION SUMMARY v1]");
    const idxRet = sysText.indexOf("[RETRIEVED | Past note]");
    assert(idxSys >= 0 && idxPin > idxSys && idxSum > idxPin && idxRet > idxSum, "System prefix must follow system -> pinned -> summary -> retrieved order");

    // Prefix stability between turns when system/pinned/summary/retrieved are unchanged
    const resNext = buildContext(conv, makeMsg("m8", "user", "Give one more example."), "llama3.2", settings, {
      pinnedNotes: [{ id: "n1", label: "Style", text: "Always include type annotations." }],
      summary: makeSummary(["m1", "m2"]),
      retrievedSnippets: [{ id: "r1", sourceLabel: "Past note", text: "Prefer strict: true in tsconfig.", sourceMessageIds: ["m1"] }],
    });
    assert(res.effectiveSystemPrompt === resNext.effectiveSystemPrompt, "Merged system prefix must stay identical across turns");
    console.log("✓ [PASS] buildContext invariants, single merged system message, and prefix stability");
  }

  // 5. Problem 1: Rolling summary replaces coveredMessageIds; oversized summary falls back without dropping covered turns
  {
    const settings = makeSettings({ numCtx: 4096 });
    const conv: Conversation = {
      id: "conv-sum",
      title: "Summary",
      modelId: "llama3.2",
      createdAt: 1,
      updatedAt: 1,
      messages: [
        makeMsg("m1", "user", "Initial question about architecture."),
        makeMsg("m2", "assistant", "Initial answer about architecture."),
        makeMsg("m3", "user", "Follow up question."),
        makeMsg("m4", "assistant", "Follow up answer."),
      ],
    };

    const res = buildContext(conv, makeMsg("m5", "user", "Continue"), "llama3.2", settings, {
      summary: makeSummary(["m1", "m2"], 2),
    });

    assert(res.report.hasSummary, "Summary should be included");
    assert(
      !res.chatMessages.some((m) => m.id === "m1" || m.id === "m2"),
      "Covered messages m1 and m2 must NOT remain in chatMessages"
    );
    assert(
      res.chatMessages.some((m) => m.id === "m3") && res.chatMessages.some((m) => m.id === "m4"),
      "Uncovered messages m3 and m4 must remain in chatMessages"
    );
    const m1Item = res.report.items.find((i) => i.id === "msg-m1");
    assert(m1Item && !m1Item.included && m1Item.reason === "Replaced by rolling summary v2", "Covered item must record exact replacement reason");

    const hugeSummary = makeSummary(["m1", "m2"], 3, "G ".repeat(4000));
    const fallbackRes = buildContext(conv, makeMsg("m5", "user", "Continue"), "llama3.2", makeSettings({ numCtx: 1024 }), {
      summary: hugeSummary,
    });
    assert(!fallbackRes.report.hasSummary, "Oversized summary must not be included");
    assert(
      fallbackRes.report.warnings.some((w) => w.code === "summary_exceeds_budget"),
      "Should emit summary_exceeds_budget warning"
    );
    assert(
      fallbackRes.chatMessages.some((m) => m.id === "m1") && fallbackRes.chatMessages.some((m) => m.id === "m2"),
      "When summary does not fit, covered messages must NOT be silently dropped"
    );
    console.log("✓ [PASS] Problem 1: summary replaces covered turns & falls back safely");
  }

  // 6. Problem 6: Effective system prompt priority & never replaced by generic prompt
  {
    const baseSettings = makeSettings({
      enableGlobalSystemPrompt: true,
      globalSystemPrompt: "GLOBAL_PROMPT_TEXT",
      modelSystemPrompts: { "llama3.2": "MODEL_PROMPT_TEXT", "prov::custom-model": "COMPOSITE_MODEL_PROMPT" },
    });

    assert(resolveEffectiveSystemPrompt({ systemPrompt: "CONV_PROMPT" }, "llama3.2", baseSettings).source === "conversation", "Conversation prompt wins");
    assert(resolveEffectiveSystemPrompt({}, "llama3.2", baseSettings).prompt === "MODEL_PROMPT_TEXT", "Model prompt beats global");
    assert(resolveEffectiveSystemPrompt({}, "prov::custom-model", baseSettings).prompt === "COMPOSITE_MODEL_PROMPT", "Composite model prompt matches");
    assert(resolveEffectiveSystemPrompt({}, "other-model", baseSettings).prompt === "GLOBAL_PROMPT_TEXT", "Global prompt used when enabled");
    assert(
      resolveEffectiveSystemPrompt({}, "other-model", makeSettings({ enableGlobalSystemPrompt: false, globalSystemPrompt: "HIDDEN" })).source === "none",
      "Disabled global prompt must not apply"
    );

    const res = buildContext(
      { id: "c", title: "t", messages: [makeMsg("m1", "user", "hi")] },
      makeMsg("m2", "user", "recall my rule"),
      "llama3.2",
      baseSettings,
      { retrievedSnippets: [{ id: "s1", sourceLabel: "Memory", text: "Rule: stay bilingual", sourceMessageIds: ["m1"] }] }
    );
    assert(res.report.systemPromptSource === "model", "System prompt source must be model");
    assert(res.effectiveSystemPrompt.includes("MODEL_PROMPT_TEXT"), "User system prompt must never be replaced when snippets exist");
    assert(res.report.breakdown.system > 0, "Effective system prompt must be counted in breakdown.system");
    console.log("✓ [PASS] Problem 6: system prompt priority, preservation & accounting");
  }

  // 7. Problem 7: No hard-coded "orbit" / "اورورا" terms or boost
  {
    const r1 = detectRecallIntentCompressor("tell me about orbit project");
    const r2 = detectRecallIntentCompressor("پروژه اورورا چی شد");
    const r3 = detectRecallIntentEngine("tell me about orbit project");
    const r4 = detectRecallIntentEngine("پروژه اورورا چی شد");

    assert(!r1.targetEntities.includes("orbit") && !r2.targetEntities.includes("اورورا"), "contextCompressor must not contain hard-coded orbit/اورورا");
    assert(!r3.targetEntities.includes("orbit") && !r4.targetEntities.includes("اورورا"), "retrievalEngine must not contain hard-coded orbit/اورورا");

    const memories: ContextMemoryItem[] = [
      {
        id: "mem-orbit",
        conversationId: "c1",
        title: "Orbit demo note",
        summary: "We named the demo project orbit temporarily.",
        keyFacts: ["demo project name: orbit"],
        topics: ["orbit", "demo"],
        compressedTokenEstimate: 12,
        compressionRatio: 0.5,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        importance: "medium",
        importanceScore: 0.6,
        tags: ["orbit", "demo"],
        stage: 1,
        compressionCycle: 1,
        version: 1,
      },
      {
        id: "mem-atlas",
        conversationId: "c1",
        title: "Atlas demo note",
        summary: "We named the demo project atlas temporarily.",
        keyFacts: ["demo project name: atlas"],
        topics: ["atlas", "demo"],
        compressedTokenEstimate: 12,
        compressionRatio: 0.5,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        importance: "medium",
        importanceScore: 0.6,
        tags: ["atlas", "demo"],
        stage: 1,
        compressionCycle: 1,
        version: 1,
      },
    ];
    const orbitRes = retrieveRelevantMemories({
      query: "tell me about orbit",
      memories,
      maxResults: 5,
      minRelevanceThreshold: 0.1,
    });
    const atlasRes = retrieveRelevantMemories({
      query: "tell me about atlas",
      memories,
      maxResults: 5,
      minRelevanceThreshold: 0.1,
    });
    assert(orbitRes.memories.length > 0 && atlasRes.memories.length > 0, "Both generic terms should match symmetrically");
    assert(
      Math.abs((orbitRes.retrievalScores["mem-orbit"] || 0) - (atlasRes.retrievalScores["mem-atlas"] || 0)) < 0.05,
      `Expected no hard-coded orbit boost (${orbitRes.retrievalScores["mem-orbit"]} vs ${atlasRes.retrievalScores["mem-atlas"]})`
    );
    console.log("✓ [PASS] Problem 7: no hard-coded orbit/اورورا terms or boost");
  }

  // 8. Pinned overflow, oversized newMessage, oversized historical message, and legacy saved chats
  {
    const smallSettings = makeSettings({ numCtx: 512 });

    const pinnedOverflow = buildContext(
      { id: "c-pin", title: "Pin", messages: [] },
      makeMsg("m-new", "user", "Hi"),
      "llama3.2",
      smallSettings,
      { pinnedNotes: [{ id: "big-pin", label: "Huge", text: "Important rule. ".repeat(300) }] }
    );
    assert(pinnedOverflow.report.warnings.some((w) => w.code === "pinned_exceeds_budget"), "Should emit pinned_exceeds_budget");
    const bigPinItem = pinnedOverflow.report.items.find((i) => i.id === "pinned-note-big-pin");
    assert(bigPinItem && !bigPinItem.included, "Oversized pin must be marked excluded");

    const hugeNewRes = buildContext(
      { id: "c-new", title: "New", messages: [] },
      makeMsg("m-huge", "user", "Long prompt word ".repeat(1500)),
      "llama3.2",
      smallSettings
    );
    assert(hugeNewRes.report.isBlockedOverflow === true, "Oversized newMessage must block overflow");
    assert(hugeNewRes.report.warnings.some((w) => w.code === "new_message_too_large"), "Should emit new_message_too_large");
    assert(hugeNewRes.messages.length === 0, "Must never silently truncate and send an oversized newMessage");
    assert(Boolean(hugeNewRes.report.overflowMessage && hugeNewRes.report.overflowMessageFa), "Must provide EN and FA overflow explanations");

    const hugeHistoryRes = buildContext(
      {
        id: "c-hist",
        title: "Hist",
        messages: [
          makeMsg("m-giant", "user", "Huge historical payload ".repeat(1200)),
          makeMsg("m-giant-a", "assistant", "Ack"),
          makeMsg("m-ok", "user", "Short question"),
        ],
      },
      makeMsg("m-next", "user", "Next"),
      "llama3.2",
      smallSettings
    );
    assert(!hugeHistoryRes.report.isBlockedOverflow, "Oversized history message should not block normal newMessage");
    assert(hugeHistoryRes.report.warnings.some((w) => w.code === "single_message_too_large"), "Should emit single_message_too_large");
    assert(!hugeHistoryRes.chatMessages.some((m) => m.id === "m-giant"), "Giant historical message must be excluded at turn boundary");

    // Legacy saved conversation without contextSettings
    const legacyConv: Conversation = {
      id: "legacy-1",
      title: "Old Chat",
      modelId: "llama3.2",
      createdAt: 1,
      updatedAt: 1,
      messages: [makeMsg("lm1", "user", "Hello"), makeMsg("lm2", "assistant", "Hi there!")],
    };
    const legacyRes = buildContext(legacyConv, makeMsg("lm3", "user", "How are you?"), "llama3.2", makeSettings());
    assert(!legacyRes.report.isBlockedOverflow && legacyRes.chatMessages.length === 3, "Legacy conversation should plan cleanly");
    console.log("✓ [PASS] Pinned overflow, oversized message guards & legacy chat compatibility");
  }

  // 9. Problem 5 & strict context flags via mocked fetch (Ollama + OpenAI-compatible)
  {
    assert(parseOllamaVersion("0.6.5")?.[1] === 6, "Should parse semver Ollama version");
    assert(supportsStrictContextFlags(undefined) === false, "Undefined version must not enable strict flags");
    assert(supportsStrictContextFlags("0.5.12") === false, "Ollama < 0.6.0 must not enable strict flags");
    assert(supportsStrictContextFlags("0.6.0") === true, "Ollama >= 0.6.0 enables strict flags");
    assert(isContextOverflowErrorMessage("request exceeds the available context size"), "Should detect context overflow text");

    const originalFetch = globalThis.fetch;
    const capturedPayloads: any[] = [];

    try {
      globalThis.fetch = (async (_url: any, init?: RequestInit) => {
        if (init?.body) capturedPayloads.push(JSON.parse(String(init.body)));
        return makeStreamResponse([
          JSON.stringify({ message: { content: "ok" }, done: false }) + "\n",
          JSON.stringify({ done: true, eval_count: 2, prompt_eval_count: 42 }) + "\n",
        ]);
      }) as typeof fetch;

      const s = makeSettings({ connectionMode: "direct" });

      // Without verified version -> num_predict sent, truncate/shift omitted
      await OllamaApi.sendChatStream({
        settings: s,
        model: "llama3.2",
        messages: [makeMsg("u1", "user", "hi")],
        numCtx: 4096,
        numPredict: 1024,
        skipSystemPromptResolution: true,
        onChunk: () => {},
      });
      const p1 = capturedPayloads[0];
      assert(p1.options.num_predict === 1024, `Expected num_predict=1024, got ${p1.options.num_predict}`);
      assert(!("truncate" in p1), "truncate flag must be omitted when ollamaVersion is unverified");
      assert(!("shift" in p1.options), "shift flag must be omitted when ollamaVersion is unverified");

      // Older version -> still omitted
      await OllamaApi.sendChatStream({
        settings: s,
        model: "llama3.2",
        messages: [makeMsg("u1", "user", "hi")],
        numCtx: 4096,
        numPredict: 512,
        ollamaVersion: "0.5.9",
        skipSystemPromptResolution: true,
        onChunk: () => {},
      });
      const p2 = capturedPayloads[1];
      assert(!("truncate" in p2) && !("shift" in p2.options), "strict flags must be omitted for 0.5.9");

      // Verified >= 0.6.0 -> truncate: false and shift: false sent
      await OllamaApi.sendChatStream({
        settings: s,
        model: "llama3.2",
        messages: [makeMsg("u1", "user", "hi")],
        numCtx: 4096,
        numPredict: 768,
        ollamaVersion: "0.6.2",
        skipSystemPromptResolution: true,
        onChunk: () => {},
      });
      const p3 = capturedPayloads[2];
      assert(p3.truncate === false && p3.options.shift === false, "strict flags must be sent for 0.6.2");
      assert(p3.options.num_predict === 768, "num_predict must equal 768");

      // Context overflow response -> Persian OllamaApiError with isContextOverflow=true
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: "prompt is too long: exceeds context length" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        })) as typeof fetch;

      let caughtOllamaOverflow: unknown;
      try {
        await OllamaApi.sendChatStream({
          settings: s,
          model: "llama3.2",
          messages: [makeMsg("u1", "user", "hi")],
          numCtx: 4096,
          numPredict: 1024,
          onChunk: () => {},
        });
      } catch (err) {
        caughtOllamaOverflow = err;
      }
      assert(
        caughtOllamaOverflow instanceof OllamaApiError &&
          caughtOllamaOverflow.isContextOverflow === true &&
          /[\u0600-\u06ff]/.test(caughtOllamaOverflow.message),
        "Expected Persian OllamaApiError with isContextOverflow=true"
      );

      // OpenAI-compatible provider uses budgeted max_tokens and detects overflow
      const provider: AIProvider = {
        id: "openai-test",
        name: "Test OpenAI",
        type: "openai",
        endpoint: "http://127.0.0.1:9999/v1",
        isEnabled: true,
        connectionMode: "direct",
        createdAt: 1,
        updatedAt: 1,
        capabilities: {
          chat: true,
          streaming: true,
          modelListing: true,
          modelDiscovery: false,
          modelDownload: false,
          modelDeletion: false,
          vision: false,
          thinking: false,
        },
      };

      globalThis.fetch = (async (_url: any, init?: RequestInit) => {
        if (init?.body) capturedPayloads.push(JSON.parse(String(init.body)));
        return makeStreamResponse(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\n', "data: [DONE]\n\n"]);
      }) as typeof fetch;

      await OpenAiApi.sendChatStream({
        provider,
        settings: s,
        model: "test-model",
        messages: [makeMsg("u1", "user", "hi")],
        maxTokens: 1500,
        numCtx: 8192,
        onChunk: () => {},
      });
      const p4 = capturedPayloads[3];
      assert(p4.max_tokens === 1500, `Expected OpenAI max_tokens=1500, got ${p4.max_tokens}`);

      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: { message: "maximum context length exceeded" } }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        })) as typeof fetch;

      let caughtOpenAiOverflow: unknown;
      try {
        await OpenAiApi.sendChatStream({
          provider,
          settings: s,
          model: "test-model",
          messages: [makeMsg("u1", "user", "hi")],
          numCtx: 8192,
          onChunk: () => {},
        });
      } catch (err) {
        caughtOpenAiOverflow = err;
      }
      assert(
        caughtOpenAiOverflow instanceof OpenAiApiError &&
          caughtOpenAiOverflow.isContextOverflow === true &&
          /[\u0600-\u06ff]/.test(caughtOpenAiOverflow.message),
        "Expected Persian OpenAiApiError with isContextOverflow=true"
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
    console.log("✓ [PASS] Problem 5: num_predict, strict flags version-gating & overflow handling");
  }

  console.log("All Phase 1 Context Engine tests passed successfully!\n");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
