// P60 · R11.1, R11.4: the /lab panel never shows a broken number.
import { LabResponseSchema, type LabResponse } from "@keen/engine";
import { fc, test } from "@fast-check/vitest";
import { expect } from "vitest";
import { labView } from "./lab-view.ts";
const count = fc.oneof(fc.constant(0), fc.nat(50), fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), fc.constant(Number.MAX_SAFE_INTEGER));
const latency = fc.option(count, { nil: null });
const outcomes = fc.record({ ok: count, timeout: count, rate_limited: count, schema_error: count, http_error: count });
const stats = fc.record({ calls: count, ok: count, retries: count, outcomes, p50Ms: latency, p95Ms: latency });
const labArb: fc.Arbitrary<LabResponse> = fc.record({
  ok: fc.constant(true as const), windowHours: fc.constant(24 as const),
  providers: fc.record({ groq: stats, workers_ai: stats, lexicon: stats }),
  degradedResponses: count, totalResponses: count,
});
const BROKEN = /NaN|undefined|null|Infinity/;
function strings(view: ReturnType<typeof labView>): string[] {
  const out = [view.degradedShare, view.degraded, view.total];
  for (const row of view.rows) {
    out.push(row.provider, row.calls, row.okShare, row.retries, row.p50, row.p95);
    for (const o of row.outcomes) out.push(o.key, o.count);
  }
  return out;
}
test.prop([labArb, fc.constantFrom(...(["en", "hi", "ta"] as const))], { numRuns: 300 })(
  "P60 · R11.4 every string is non-empty and none reads NaN, undefined, null or Infinity",
  (lab, lang) => {
    expect(LabResponseSchema.safeParse(lab).success).toBe(true);
    for (const text of strings(labView(lab, lang))) {
      expect(text).not.toBe("");
      expect(text).not.toMatch(BROKEN);
    }
  },
);
test.prop([labArb], { numRuns: 100 })("P60 · R11.1 one row per provider, in a fixed order, whatever the counts", (lab) => {
  expect(labView(lab, "en").rows.map((r) => r.provider)).toEqual(["groq", "workers_ai", "lexicon"]);
});
