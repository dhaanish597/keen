// R12.1, R12.2: replay windows and the three metrics, on hand-built simulations.
import { describe, expect, test } from "vitest";
import {
  WINDOW_TURNS,
  aggregate,
  buildWindow,
  median,
  scoreScript,
  simulateScript,
} from "../lib/eval-metrics.mjs";

function turns(count) {
  return Array.from({ length: count }, (_, i) => ({
    speaker: i % 2 === 0 ? "caller" : "user",
    text: `line ${i}`,
    t: i * 2.5,
  }));
}

function script(overrides = {}) {
  return {
    id: "bank_kyc-en-01",
    family: "bank_kyc",
    lang: "en",
    script: "latin",
    label: "scam",
    turns: turns(10),
    stage_marks: [],
    money_turn: 5,
    review: "done",
    ...overrides,
  };
}

function benign(overrides = {}) {
  return script({
    id: "benign-delivery-en-01",
    family: "benign",
    label: "benign",
    benign_kind: "delivery",
    money_turn: null,
    ...overrides,
  });
}

// One simulated row per turn. `at` maps a turn to what happened there.
function rows(length, at = {}) {
  let stage = 0;
  return Array.from({ length }, (_, turn) => {
    const hit = at[turn] ?? {};
    stage = Math.max(stage, hit.stage ?? 0);
    return { turn, stage, risk: hit.risk ?? 0, events: hit.events ?? [] };
  });
}

describe("buildWindow", () => {
  test("is the last 6 turns up to and including the current one, with schema-valid ids", () => {
    const s = script();
    const window = buildWindow(s, 8);
    expect(WINDOW_TURNS).toBe(6);
    expect(window.map((u) => u.id)).toEqual(["t3", "t4", "t5", "t6", "t7", "t8"]);
    expect(window.at(-1)).toEqual({ id: "t8", t: 20, text: "line 8" });
    expect(buildWindow(s, 1).map((u) => u.id)).toEqual(["t0", "t1"]);
    for (const u of window) expect(u.id).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
  });
});

describe("simulateScript", () => {
  test("calls step once per turn with a growing then sliding window, no candidates, and carries the state", () => {
    const calls = [];
    const engine = {
      initialState: (id) => ({ id, n: 0 }),
      step: (state, input) => {
        calls.push({ state, input });
        return {
          state: { ...state, n: state.n + 1 },
          verdict: { stage: state.n, risk: state.n * 10 },
          events: state.n === 2 ? [{ type: "cut_in" }] : [],
        };
      },
    };
    const result = simulateScript(script(), engine);
    expect(calls).toHaveLength(10);
    expect(calls.map((c) => c.input.window.length)).toEqual([1, 2, 3, 4, 5, 6, 6, 6, 6, 6]);
    expect(calls.every((c) => c.input.candidates.length === 0 && c.input.lang === "en")).toBe(true);
    expect(calls.map((c) => c.state.n)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(calls[3]?.input.now).toBe(7500);
    expect(result[2]).toEqual({ turn: 2, stage: 2, risk: 20, events: ["cut_in"] });
    expect(result).toHaveLength(10);
  });

  test("the session id is valid and derived from the script id", () => {
    const seen = [];
    simulateScript(script(), {
      initialState: (id) => {
        seen.push(id);
        return {};
      },
      step: (state) => ({ state, verdict: { stage: 0, risk: 0 }, events: [] }),
    });
    expect(seen[0]).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });
});

describe("scoreScript: recall", () => {
  test("stage 4 at the money turn counts", () => {
    const s = scoreScript(script(), rows(10, { 5: { stage: 4 } }));
    expect(s.warned).toBe(true);
  });

  test("stage 4 one turn after the money turn does not count", () => {
    const s = scoreScript(script(), rows(10, { 6: { stage: 4 } }));
    expect(s.warned).toBe(false);
  });

  test("stage 3 never counts, and stage 5 before the money turn does", () => {
    expect(scoreScript(script(), rows(10, { 2: { stage: 3 } })).warned).toBe(false);
    expect(scoreScript(script(), rows(10, { 1: { stage: 5 } })).warned).toBe(true);
  });
});

describe("scoreScript: lead and false keen", () => {
  test("lead is money turn minus the first cut_in turn when the cut-in is not after the money turn", () => {
    expect(scoreScript(script(), rows(10, { 2: { events: ["cut_in", "taar"] } })).lead).toBe(3);
    expect(scoreScript(script(), rows(10, { 5: { events: ["cut_in"] } })).lead).toBe(0);
  });

  test("a cut-in after the money turn gives no lead", () => {
    expect(scoreScript(script(), rows(10, { 7: { events: ["cut_in"] } })).lead).toBeNull();
  });

  test("a scam that never cut in gives no lead", () => {
    expect(scoreScript(script(), rows(10)).lead).toBeNull();
  });

  test("a benign script is a false keen when the keen fires at any turn", () => {
    expect(scoreScript(benign(), rows(10, { 9: { events: ["keen"] } })).falseKeen).toBe(true);
    expect(scoreScript(benign(), rows(10, { 4: { events: ["cut_in", "taar"] } })).falseKeen).toBe(false);
    expect(scoreScript(benign(), rows(10, { 4: { events: ["cut_in"] } })).falseCutIn).toBe(true);
  });

  test("scores carry the ids and tags needed for grouping, and the strongest turn", () => {
    const s = scoreScript(script(), rows(10, { 3: { stage: 4, risk: 60 } }));
    expect(s).toMatchObject({ id: "bank_kyc-en-01", family: "bank_kyc", lang: "en", label: "scam", firstStage4: 3, maxStage: 4, maxRisk: 60 });
  });
});

describe("median", () => {
  test("odd, even and empty counts", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([5])).toBe(5);
    expect(median([])).toBeNull();
  });
});

function scored(over) {
  return {
    id: "x",
    family: "bank_kyc",
    lang: "en",
    label: "scam",
    benign_kind: null,
    review: "done",
    warned: false,
    lead: null,
    falseKeen: false,
    falseCutIn: false,
    ...over,
  };
}

describe("aggregate", () => {
  test("overall recall, false-keen rate and median lead with counts", () => {
    const result = aggregate([
      scored({ warned: true, lead: 4 }),
      scored({ warned: true, lead: 2 }),
      scored({ warned: false }),
      scored({ warned: true, lead: 3 }),
      scored({ label: "benign", family: "benign", falseKeen: true }),
      scored({ label: "benign", family: "benign" }),
    ]);
    expect(result.overall).toEqual({
      scam: { n: 4, warned: 3, recall: 0.75 },
      benign: { n: 2, falseKeen: 1, falseKeenRate: 0.5, falseCutIn: 0, falseCutInRate: 0 },
      lead: { n: 3, median: 3 },
    });
  });

  test("a metric with denominator 0 is null, never 0 or NaN", () => {
    const onlyBenign = aggregate([scored({ label: "benign", family: "benign" })]);
    expect(onlyBenign.overall.scam).toEqual({ n: 0, warned: 0, recall: null });
    expect(onlyBenign.overall.lead).toEqual({ n: 0, median: null });
    const onlyScam = aggregate([scored({ warned: false })]);
    expect(onlyScam.overall.benign.falseKeenRate).toBeNull();
    expect(onlyScam.overall.lead.median).toBeNull();
    expect(aggregate([]).overall.scam.recall).toBeNull();
  });

  test("lead counts only warned scams that have one", () => {
    const result = aggregate([scored({ warned: true, lead: 6 }), scored({ warned: false, lead: null })]);
    expect(result.overall.lead).toEqual({ n: 1, median: 6 });
  });

  test("groups by language, family and benign kind", () => {
    const result = aggregate([
      scored({ lang: "en", family: "bank_kyc", warned: true, lead: 2 }),
      scored({ lang: "hi", family: "bank_kyc", warned: false }),
      scored({ lang: "hi", family: "job_task", warned: true, lead: 4 }),
      scored({ lang: "hi", family: "benign", label: "benign", benign_kind: "delivery", falseKeen: true }),
    ]);
    expect(Object.keys(result.byLang)).toEqual(["en", "hi", "ta"]);
    expect(result.byLang.en.scam).toEqual({ n: 1, warned: 1, recall: 1 });
    expect(result.byLang.hi.scam).toEqual({ n: 2, warned: 1, recall: 0.5 });
    expect(result.byLang.ta.scam.recall).toBeNull();
    expect(result.byFamily.bank_kyc.scam).toEqual({ n: 2, warned: 1, recall: 0.5 });
    expect(result.byFamily.job_task.lead).toEqual({ n: 1, median: 4 });
    expect(result.byFamily.benign.benign.falseKeen).toBe(1);
    expect(result.byBenignKind.delivery.benign).toMatchObject({ n: 1, falseKeen: 1, falseKeenRate: 1 });
  });

  test("counts scripts still pending language review", () => {
    const result = aggregate([scored({ review: "pending" }), scored({ review: "done" }), scored({ review: "pending" })]);
    expect(result.reviewPending).toBe(2);
  });
});
