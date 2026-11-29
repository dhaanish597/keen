import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { StepInput } from "../../src/api.ts";
import { fuse, fuseAll } from "../../src/fusion.ts";
import { computeRisk } from "../../src/risk.ts";
import { candidateStage } from "../../src/stage.ts";
import { fusedSet, scamSignal, session, weights } from "./arbitraries.ts";
import { FIXTURE_PHRASES } from "./fixtures/lexicon.ts";
import { runSession, withWeights } from "./session-helpers.ts";

const AUTHORITY = FIXTURE_PHRASES.AUTHORITY_CLAIM.en[0];
const PAYMENT = FIXTURE_PHRASES.PAYMENT_DEMAND.en[0];
const AUTHORITY_FLOOR = 85;
const NOISE_CUT = 200;

describe("P03 · R7.4 authority plus payment means stage 5 and risk >= 85", () => {
  it("P03 · R7.4 set level: both types present in any fused set and any weights", () => {
    fc.assert(
      fc.property(fusedSet, scamSignal, scamSignal, weights, (noise, a, p, w) => {
        const authority = { ...a, type: "AUTHORITY_CLAIM" as const };
        const payment = { ...p, type: "PAYMENT_DEMAND" as const };
        const fused = fuse(noise, fuseAll([payment, authority]));
        expect(candidateStage(fused)).toBe(5);
        expect(computeRisk(fused, w)).toBeGreaterThanOrEqual(AUTHORITY_FLOOR);
      }),
      { numRuns: 300 },
    );
  });

  // Appends a phrase to one utterance of one step; the rest of the window is left as drawn.
  function inject(inputs: readonly StepInput[], at: number, index: number, phrase: string): StepInput[] {
    return inputs.map((input, i) => {
      if (i !== at) return input;
      const target = index % input.window.length;
      const window = input.window.map((u, j) =>
        j === target ? { ...u, text: `${u.text.slice(0, NOISE_CUT)} ${phrase}` } : u,
      );
      return { ...input, window };
    });
  }

  it("P03 · R7.4 session level: both phrases in any order, steps and weights give stage 5 and risk >= 85 from then on", () => {
    fc.assert(
      fc.property(
        session,
        fc.nat(),
        fc.nat(),
        fc.nat(),
        fc.nat(),
        weights,
        (inputs, stepA, stepP, indexA, indexP, w) => {
          const a = stepA % inputs.length;
          const p = stepP % inputs.length;
          const planted = inject(inject(inputs, a, indexA, AUTHORITY), p, indexP, PAYMENT);
          const results = runSession(planted, withWeights(w));
          const seen = new Set<string>();
          let both = false;
          for (const result of results) {
            for (const signal of result.accepted) seen.add(signal.type);
            both = both || (seen.has("AUTHORITY_CLAIM") && seen.has("PAYMENT_DEMAND"));
            if (both) {
              expect(result.verdict.stage).toBe(5);
              expect(result.verdict.risk).toBeGreaterThanOrEqual(AUTHORITY_FLOOR);
            }
          }
          expect(both).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });
});
