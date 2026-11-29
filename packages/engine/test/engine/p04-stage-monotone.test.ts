import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { session, sessionOf, utteranceText } from "./arbitraries.ts";
import { runSession } from "./session-helpers.ts";

describe("P04 · R7.2 stage never goes down; stage 5 is absorbing", () => {
  it("P04 · R7.2 verdict stages form a non-decreasing sequence", () => {
    fc.assert(
      fc.property(session, (inputs) => {
        const stages = runSession(inputs).map((r) => r.verdict.stage);
        for (let i = 1; i < stages.length; i += 1) {
          expect(stages[i]).toBeGreaterThanOrEqual(stages[i - 1] ?? 0);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("P04 · R7.3 every stage after a 5 is 5, and the state stage matches the verdict", () => {
    fc.assert(
      fc.property(sessionOf(utteranceText), (inputs) => {
        const results = runSession(inputs);
        const firstFive = results.findIndex((r) => r.verdict.stage === 5);
        if (firstFive >= 0) {
          for (const r of results.slice(firstFive)) expect(r.verdict.stage).toBe(5);
        }
        for (const r of results) expect(r.state.stage).toBe(r.verdict.stage);
      }),
      { numRuns: 300 },
    );
  });

  it("P04 · R7.1 stage 5 is absorbing after a credential request even when later windows are neutral", () => {
    const neutral = { lang: "en" as const, candidates: [] };
    const results = runSession([
      { ...neutral, now: 1, window: [{ id: "u1", t: 0, text: "read me the otp" }] },
      { ...neutral, now: 2, window: [{ id: "u1", t: 1, text: "hello how are you" }] },
      { ...neutral, now: 3, window: [{ id: "u1", t: 2, text: "we will never ask for your otp" }] },
    ]);
    expect(results.map((r) => r.verdict.stage)).toEqual([5, 5, 5]);
  });
});
