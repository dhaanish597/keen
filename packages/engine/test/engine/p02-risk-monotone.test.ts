import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fuse, fuseAll } from "../../src/fusion.ts";
import { computeRisk } from "../../src/risk.ts";
import { STAGE_OF, type Signal } from "../../src/signals.ts";
import { fusedSet, scamSignal, signal, weights } from "./arbitraries.ts";

describe("P02 · R5.5 adding a scam signal never lowers risk", () => {
  it("P02 · R5.5 risk(fuse(F, s)) >= risk(F) for any fused set, scam signal and weights", () => {
    fc.assert(
      fc.property(fusedSet, scamSignal, weights, (fused, signal, w) => {
        const before = computeRisk(fused, w);
        const after = computeRisk(fuse(fused, fuseAll([signal])), w);
        expect(after).toBeGreaterThanOrEqual(before);
      }),
      { numRuns: 300 },
    );
  });

  it("P02 · R5.2 a stage-5 signal added to LEGIT plus lower-stage signals does not lower risk", () => {
    const stageFive = scamSignal.filter((s) => STAGE_OF[s.type] === 5);
    const lowerStage = fc.array(
      signal.filter((s) => STAGE_OF[s.type] < 5),
      { minLength: 1, maxLength: 8 },
    );
    const legit = signal.map((s): Signal => ({ ...s, type: "LEGIT_MARKER" }));
    fc.assert(
      fc.property(lowerStage, legit, stageFive, weights, (signals, legitSignal, added, w) => {
        const before = fuseAll([...signals, legitSignal]);
        const after = fuse(before, fuseAll([added]));
        expect(computeRisk(after, w)).toBeGreaterThanOrEqual(computeRisk(before, w));
      }),
      { numRuns: 300 },
    );
  });
});
