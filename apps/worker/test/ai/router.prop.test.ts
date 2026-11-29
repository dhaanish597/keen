import { AnalyzeResponseSchema, redactWindow } from "@keen/engine";
import type { AnalyzeRequest } from "@keen/engine";
import { describe, expect } from "vitest";
import { OUTCOMES } from "../../src/ai/engine-ai.ts";
import { routeAnalyze } from "../../src/ai/router.ts";
import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";
import { anyString, splitWindow } from "../../../../packages/engine/test/redaction/arbitraries.ts";
import { oracleMaxRun } from "../../../../packages/engine/test/redaction/oracle.ts";
import { budget, fakeClock, fakeProvider, signalsJson, testCooldown, text } from "../support/fake-providers.ts";
import type { Step } from "../support/fake-providers.ts";
const RUNS = { numRuns: 150 };
const TAGS = [
  "valid", "valid_empty", "ungrounded", "broken_json", "wrong_envelope", "unknown_enum", "all_malformed",
  "r429", "r5xx", "throw", "bad_shape", "network", "hang",
] as const;
type Tag = (typeof TAGS)[number];
const tag: fc.Arbitrary<Tag> = fc.oneof(
  { weight: 1, arbitrary: fc.constant<Tag>("hang") },
  { weight: 12, arbitrary: fc.constantFrom(...TAGS.filter((t) => t !== "hang")) },
);
const sequence = fc.array(tag, { minLength: 1, maxLength: 3 });
const windowTexts = fc
  .oneof(
    fc.array(anyString, { minLength: 1, maxLength: 6 }),
    splitWindow.filter((texts) => texts.length <= 6).map((texts) => [...texts]),
  )
  .map((texts) => texts.map((t) => (t === "" ? "x" : t.slice(0, 500))));
function toRequest(texts: readonly string[]): AnalyzeRequest {
  const clean = redactWindow(texts);
  return { lang: "en", window: clean.map((text, i) => ({ id: `u${i}`, t: i, text: text === "" ? "x" : text })) };
}
function stepOf(t: Tag, req: AnalyzeRequest): Step {
  const first = req.window[0];
  const evidence = (first?.text ?? "x").slice(0, 20);
  const item = { type: "ACCUSATION", confidence: 0.9, evidence, utteranceId: first?.id ?? "u0" };
  switch (t) {
    case "valid": return signalsJson(item);
    case "valid_empty": return text('{"signals":[]}');
    case "ungrounded": return signalsJson({ ...item, evidence: "words nobody said \u0001" });
    case "broken_json": return text('{"signals": [');
    case "wrong_envelope": return text('["signals"]');
    case "unknown_enum": return signalsJson({ ...item, type: "NOT_A_TYPE" });
    case "all_malformed": return signalsJson({ ...item, confidence: "high" });
    case "r429": return { ok: false, kind: "rate_limited", retryAfterS: 5 };
    case "r5xx": return { ok: false, kind: "http_error" };
    case "bad_shape": return { ok: false, kind: "bad_shape" };
    case "network": return { ok: false, kind: "network" };
    case "throw": return "throw";
    case "hang": return "hang";
  }
}
async function run(texts: readonly string[], groq: readonly Tag[], workers: readonly Tag[]) {
  const req = toRequest(texts);
  const g = fakeProvider("groq", groq.map((t) => stepOf(t, req)));
  const w = fakeProvider("workers_ai", workers.map((t) => stepOf(t, req)));
  const result = await routeAnalyze(
    { providers: [g, w], budget: budget(40), cooldown: testCooldown(), now: fakeClock(), timeoutMs: 12, systemPrompt: "S" },
    req,
  );
  return { req, g, w, result };
}
describe("P14 every provider outcome yields a schema-valid response", () => {
  test.prop([windowTexts, sequence, sequence], RUNS)(
    "P14 · R4.1-R4.5, R5.1 schema-valid, degraded exactly when nothing succeeded",
    async (texts, groq, workers) => {
      const { result, req } = await run(texts, groq, workers);
      const parsed = AnalyzeResponseSchema.safeParse(result.response);
      expect(parsed.success).toBe(true);
      expect(result.response.ok).toBe(true);
      if (!result.response.ok) return;
      const anySucceeded = result.attempts.some((a) => a.provider !== "lexicon" && a.ok);
      expect(result.response.degraded).toBe(!anySucceeded);
      expect(result.response.degraded).toBe(result.response.provider === "lexicon");
      expect(result.attempts.at(-1)?.provider === "lexicon").toBe(result.response.degraded);
      for (const a of result.attempts) expect(OUTCOMES).toContain(a.outcome);
      const texts2 = new Map(req.window.map((u) => [u.id, u.text] as const));
      for (const s of result.response.signals) {
        expect(s.source).toBe("llm");
        expect(texts2.get(s.utteranceId)?.includes(s.evidence)).toBe(true);
      }
    },
  );
  test.prop([windowTexts, sequence, sequence], RUNS)(
    "P14 · R4.3 each provider gets at most one repair and its first and repair attempts share one signal",
    async (texts, groq, workers) => {
      const { g, w } = await run(texts, groq, workers);
      for (const p of [g, w]) {
        expect(p.calls.length).toBeLessThanOrEqual(2);
        if (p.calls.length === 2) expect(p.calls[1]?.signal).toBe(p.calls[0]?.signal);
      }
    },
  );
});
describe("P10 at the router boundary", () => {
  test.prop([windowTexts, sequence, sequence], RUNS)(
    "P10 · R3.2 no message sent to a provider holds a run of 6 or more digits in caller text",
    async (texts, groq, workers) => {
      const { g, w } = await run(texts, groq, workers);
      for (const call of [...g.calls, ...w.calls]) {
        const user = call.messages[1]?.content ?? "";
        // Utterance ids are station-assigned labels, not speech; only the text after "[id] " is checked.
        for (const line of user.split("\n").slice(1, -1)) {
          expect(oracleMaxRun(line.replace(/^\[[^\]]*\] /, ""))).toBeLessThan(6);
        }
      }
    },
  );
});
