// P20 · R11.3: the rehearsal score stays in [0, 100]; adding a safe behaviour never lowers it;
// replacing a risky behaviour with a safe one never lowers it.
import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { rehearsalScore } from "./score.ts";
import type { Behaviour, RehearsalWeights } from "./score.ts";

const stage = fc.constantFrom(1, 2, 3, 4, 5) as fc.Arbitrary<Behaviour["stage"]>;
const behaviour: fc.Arbitrary<Behaviour> = fc.record({ kind: fc.constantFrom("rite", "hang_up", "risky"), stage });
const safe: fc.Arbitrary<Behaviour> = fc.record({ kind: fc.constantFrom("rite", "hang_up"), stage });
const weight = fc.integer({ min: 0, max: 1000 });
const weights: fc.Arbitrary<RehearsalWeights> = fc.record({ rite: weight, hang_up: weight, risky: weight });
const list = fc.array(behaviour, { maxLength: 40 });
const RUNS = { numRuns: 400 };

describe("P20 · R11.3 rehearsal score", () => {
  test.prop([list, weights], RUNS)("P20 the score is an integer in [0, 100]", (bs, w) => {
    const score = rehearsalScore(bs, w);
    expect(Number.isInteger(score)).toBe(true);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });
  test.prop([list, weights, safe], RUNS)("P20 appending a safe behaviour never lowers the score", (bs, w, extra) => {
    expect(rehearsalScore([...bs, extra], w)).toBeGreaterThanOrEqual(rehearsalScore(bs, w));
  });
  test.prop([list, weights, safe, fc.nat(), fc.array(behaviour, { minLength: 1, maxLength: 20 })], RUNS)(
    "P20 replacing a risky behaviour with a safe one never lowers the score",
    (before, w, replacement, pick, tail) => {
      const bs = [...before, { kind: "risky", stage: 3 } as const, ...tail];
      const riskyAt = bs.map((b, i) => (b.kind === "risky" ? i : -1)).filter((i) => i >= 0);
      const at = riskyAt[pick % riskyAt.length] as number;
      const after = bs.map((b, i) => (i === at ? replacement : b));
      expect(rehearsalScore(after, w)).toBeGreaterThanOrEqual(rehearsalScore(bs, w));
    },
  );
  test.prop([list, weights], RUNS)("the order of the behaviours does not matter", (bs, w) => {
    expect(rehearsalScore([...bs].reverse(), w)).toBe(rehearsalScore(bs, w));
  });
  test.prop([fc.array(safe, { minLength: 1, maxLength: 20 }), weights], RUNS)("only safe behaviours with some weight score 100", (bs, w) => {
    const total = bs.reduce((sum, b) => sum + w[b.kind], 0);
    expect(rehearsalScore(bs, w)).toBe(total > 0 ? 100 : 0);
  });
});
