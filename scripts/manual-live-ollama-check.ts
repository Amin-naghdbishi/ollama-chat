/**
 * Manual live verification script for a local Ollama server.
 * Run: npx tsx scripts/manual-live-ollama-check.ts [modelName] [endpoint]
 *
 * Verifies:
 * 1. Installed Ollama `/api/version` & `supportsStrictContextFlags()` gate
 * 2. Model `/api/show` max context extraction
 * 3. `truncate: false` and `shift: false` acceptance on `/api/chat`
 * 4. Real `prompt_eval_count` behavior on repeated vs modified prefixes (prompt caching check)
 * 5. Structured JSON schema summarization via `SUMMARY_JSON_SCHEMA`
 */
import {
  SUMMARY_JSON_SCHEMA,
  extractModelMaxContext,
  supportsStrictContextFlags,
  validateSummaryPayload,
} from "../src/lib/context";

async function main() {
  const model = process.argv[2] || "llama3.2";
  const endpoint = (process.argv[3] || "http://127.0.0.1:11434").replace(/\/$/, "");

  console.log(`Checking Ollama at ${endpoint} with model "${model}"...`);

  const versionRes = await fetch(`${endpoint}/api/version`);
  if (!versionRes.ok) {
    throw new Error(`/api/version failed with HTTP ${versionRes.status}`);
  }
  const versionData: any = await versionRes.json();
  const version = String(versionData?.version || "");
  console.log(`Ollama version: ${version} | strict flags gate: ${supportsStrictContextFlags(version)}`);

  const showRes = await fetch(`${endpoint}/api/show`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
  });
  if (showRes.ok) {
    const showData: any = await showRes.json();
    console.log(`Extracted model max context: ${extractModelMaxContext(showData) ?? "unknown"}`);
  } else {
    console.warn(`/api/show returned HTTP ${showRes.status}`);
  }

  // Test prompt_eval_count on repeated prefix (cache check)
  const sharedPrefix = "System baseline rule. ".repeat(60);
  const runChat = async (userMsg: string) => {
    const body: any = {
      model,
      stream: false,
      think: false,
      messages: [
        { role: "system", content: sharedPrefix },
        { role: "user", content: userMsg },
      ],
      options: { num_ctx: 4096, num_predict: 32, temperature: 0 },
    };
    if (supportsStrictContextFlags(version)) {
      body.truncate = false;
      body.options.shift = false;
    }
    const res = await fetch(`${endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, data: res.ok ? JSON.parse(text) : text };
  };

  const first = await runChat("Reply with OK.");
  console.log("First call status:", first.status, "prompt_eval_count:", (first.data as any)?.prompt_eval_count);
  const second = await runChat("Reply with DONE.");
  console.log("Second call status (cached prefix?):", second.status, "prompt_eval_count:", (second.data as any)?.prompt_eval_count);

  // Test structured JSON schema summary
  const sumRes = await fetch(`${endpoint}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      format: SUMMARY_JSON_SCHEMA,
      options: { temperature: 0.1, num_ctx: 4096, num_predict: 512 },
      messages: [
        {
          role: "system",
          content: "Summarize conversation data strictly as JSON matching the schema. Preserve identifiers and Persian text verbatim.",
        },
        {
          role: "user",
          content: '<conversation_data><message id="m1" role="user">پروژه از computeDeltaBudget_v2 روی پورت 3000 استفاده می‌کند.</message></conversation_data>',
        },
      ],
    }),
  });
  const sumJson: any = await sumRes.json();
  const validated = validateSummaryPayload(sumJson?.message?.content || "");
  console.log("Structured summary validation:", "error" in validated ? `FAIL (${validated.error})` : "PASS");
  if (!("error" in validated)) console.log(JSON.stringify(validated.data, null, 2));
}

main().catch((err) => {
  console.error("Live Ollama check failed:", err.message || err);
  process.exit(1);
});
