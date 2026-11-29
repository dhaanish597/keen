import { LabResponseSchema, type LabResponse } from "@keen/engine";
import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { labBars } from "./lab-bars.ts";
import { DASH, labView } from "./lab-view.ts";

const zero = { ok: 0, timeout: 0, rate_limited: 0, schema_error: 0, http_error: 0 };
type Stats = LabResponse["providers"]["groq"];
const stats = (over: Partial<Stats> = {}): Stats => ({ calls: 0, ok: 0, retries: 0, outcomes: zero, p50Ms: null, p95Ms: null, ...over });
const lab = (providers: LabResponse["providers"], total = 0, degraded = 0): LabResponse => ({
  ok: true, windowHours: 24, providers, degradedResponses: degraded, totalResponses: total,
});
const bars = (l: LabResponse) => labBars(l, labView(l, "en"), "en");

describe("labBars (lane Y)", () => {
  it("gives each provider its share of the calls and prints it", () => {
    const result = bars(lab({ groq: stats({ calls: 30, p50Ms: 400, p95Ms: 2000 }), workers_ai: stats({ calls: 10, p50Ms: 800, p95Ms: 1000 }), lexicon: stats() }, 40, 0));
    expect(result.map((r) => r.provider)).toEqual(["groq", "workers_ai", "lexicon"]);
    expect(result.map((r) => r.sharePct)).toEqual([75, 25, 0]);
    expect(result.map((r) => r.shareText)).toEqual(["75%", "25%", "0%"]);
    expect(result.map((r) => r.callsText)).toEqual(["30", "10", "0"]);
  });
  it("puts every latency bar on one scale: the slowest figure fills the bar", () => {
    const [groq, ai] = bars(lab({ groq: stats({ calls: 1, p50Ms: 500, p95Ms: 2000 }), workers_ai: stats({ calls: 1, p50Ms: 1000, p95Ms: 1000 }), lexicon: stats() }));
    expect(groq?.p95Pct).toBe(100);
    expect(groq?.p50Pct).toBe(25);
    expect(ai?.p50Pct).toBe(50);
    expect(groq?.p95Text).toBe("2,000");
  });
  it("shows dashes and no bar when nothing was measured", () => {
    const result = bars(lab({ groq: stats(), workers_ai: stats(), lexicon: stats() }));
    for (const r of result) {
      expect([r.sharePct, r.p50Pct, r.p95Pct]).toEqual([0, null, null]);
      expect([r.shareText, r.p50Text, r.p95Text]).toEqual([DASH, DASH, DASH]);
    }
  });
  it("keeps a tiny but real figure visible, and a zero latency at zero", () => {
    const [groq, ai] = bars(lab({ groq: stats({ calls: 1, p50Ms: 0, p95Ms: 10_000 }), workers_ai: stats({ calls: 1, p50Ms: 1, p95Ms: 1 }), lexicon: stats({ calls: 9_999 }) }));
    expect(groq?.p50Pct).toBe(0);
    expect(ai?.p50Pct).toBe(2);
    expect(groq?.sharePct).toBe(2);
  });
});

const count = fc.oneof(fc.constant(0), fc.nat(50), fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }));
const latency = fc.option(count, { nil: null });
const outcomes = fc.record({ ok: count, timeout: count, rate_limited: count, schema_error: count, http_error: count });
const statsArb = fc.record({ calls: count, ok: count, retries: count, outcomes, p50Ms: latency, p95Ms: latency });
const labArb: fc.Arbitrary<LabResponse> = fc.record({
  ok: fc.constant(true as const), windowHours: fc.constant(24 as const),
  providers: fc.record({ groq: statsArb, workers_ai: statsArb, lexicon: statsArb }), degradedResponses: count, totalResponses: count,
});

test.prop([labArb, fc.constantFrom(...(["en", "hi", "ta"] as const))], { numRuns: 300 })(
  "P60 · R11.4 every bar length is a finite percentage and no printed figure reads NaN, undefined or Infinity",
  (l, lang) => {
    expect(LabResponseSchema.safeParse(l).success).toBe(true);
    for (const r of labBars(l, labView(l, lang), lang)) {
      for (const pct of [r.sharePct, r.p50Pct, r.p95Pct]) {
        if (pct !== null) expect(Number.isFinite(pct) && pct >= 0 && pct <= 100).toBe(true);
      }
      for (const text of [r.shareText, r.callsText, r.p50Text, r.p95Text]) expect(text).not.toMatch(/NaN|undefined|null|Infinity|^$/);
    }
  },
);
