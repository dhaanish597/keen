import type { LabResponse } from "@keen/engine";
import { describe, expect, it } from "vitest";
import { DASH, labView } from "./lab-view.ts";
const zeroOutcomes = { ok: 0, timeout: 0, rate_limited: 0, schema_error: 0, http_error: 0 };
const stats = (over: Partial<LabResponse["providers"]["groq"]> = {}): LabResponse["providers"]["groq"] => ({
  calls: 0, ok: 0, retries: 0, outcomes: zeroOutcomes, p50Ms: null, p95Ms: null, ...over,
});
const lab = (over: Partial<LabResponse> = {}): LabResponse => ({
  ok: true, windowHours: 24, degradedResponses: 0, totalResponses: 0,
  providers: { groq: stats(), workers_ai: stats(), lexicon: stats() }, ...over,
});
describe("labView (ops-hardening 11.1, 11.4)", () => {
  it("lists the providers in the order Keen asks them", () => {
    expect(labView(lab(), "en").rows.map((r) => r.provider)).toEqual(["groq", "workers_ai", "lexicon"]);
  });
  it("shows a dash, not a number, for an empty window, null latencies and zero denominators", () => {
    const view = labView(lab(), "en");
    expect(view.empty).toBe(true);
    expect(view.degradedShare).toBe(DASH);
    for (const row of view.rows) {
      expect([row.okShare, row.p50, row.p95]).toEqual([DASH, DASH, DASH]);
      expect(row.calls).toBe("0");
      expect(row.outcomes).toEqual([]);
    }
  });
  it("formats counts, shares and latencies for one busy provider", () => {
    const groq = stats({ calls: 1_234, ok: 1_000, retries: 12, outcomes: { ...zeroOutcomes, ok: 1_000, timeout: 200, rate_limited: 34 }, p50Ms: 310, p95Ms: 1_450 });
    const view = labView(lab({ providers: { ...lab().providers, groq }, totalResponses: 1_100, degradedResponses: 110 }), "en");
    const row = view.rows[0];
    expect(row).toEqual({
      provider: "groq", calls: "1,234", okShare: "81%", retries: "12",
      outcomes: [{ key: "ok", count: "1,000" }, { key: "timeout", count: "200" }, { key: "rate_limited", count: "34" }],
      p50: "310", p95: "1,450",
    });
    expect(view.total).toBe("1,100");
    expect(view.degradedShare).toBe("10%");
    expect(view.degraded).toBe("110");
    expect(view.empty).toBe(false);
  });
  it("groups digits the way the language does", () => {
    const groq = stats({ calls: 1_234_567, ok: 1_234_567 });
    expect(labView(lab({ providers: { ...lab().providers, groq } }), "hi").rows[0]?.calls).toBe("12,34,567");
  });
  it("is not empty when only the word list answered", () => {
    const lexicon = stats({ calls: 3, ok: 3, outcomes: { ...zeroOutcomes, ok: 3 } });
    expect(labView(lab({ providers: { ...lab().providers, lexicon }, totalResponses: 3, degradedResponses: 3 }), "en").empty).toBe(false);
  });
  it("keeps a share at or under 100% when counts disagree", () => {
    const groq = stats({ calls: 2, ok: 5 });
    expect(labView(lab({ providers: { ...lab().providers, groq } }), "en").rows[0]?.okShare).toBe("100%");
    expect(labView(lab({ totalResponses: 1, degradedResponses: 9 }), "en").degradedShare).toBe("100%");
  });
  it("does not change its input", () => {
    const input = lab({ totalResponses: 4 });
    const before = JSON.stringify(input);
    labView(input, "ta");
    expect(JSON.stringify(input)).toBe(before);
  });
});
