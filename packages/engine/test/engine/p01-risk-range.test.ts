import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fuseAll } from "../../src/fusion.ts";
import { computeRisk } from "../../src/risk.ts";
import { signalList, weights } from "./arbitraries.ts";

describe("P01 · R5.4 risk is an integer in [0, 100]", () => {
  it("P01 · R5.4 any signal set and any schema-valid weights give an integer in range", () => {
    fc.assert(
      fc.property(signalList, weights, (signals, w) => {
        const risk = computeRisk(fuseAll(signals), w);
        expect(Number.isInteger(risk)).toBe(true);
        expect(risk).toBeGreaterThanOrEqual(0);
        expect(risk).toBeLessThanOrEqual(100);
      }),
      { numRuns: 300 },
    );
  });
});
