import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fuse } from "../../src/fusion.ts";
import { fusedSet } from "./arbitraries.ts";

describe("P05 · R6.3 fusion is commutative", () => {
  it("P05 · R6.3 fuse(a, b) deep-equals fuse(b, a) for any fused sets", () => {
    fc.assert(
      fc.property(fusedSet, fusedSet, (a, b) => {
        expect(fuse(a, b)).toEqual(fuse(b, a));
      }),
      { numRuns: 300 },
    );
  });

  it("P05 · R6.2 keys come out in the same order whichever way round", () => {
    fc.assert(
      fc.property(fusedSet, fusedSet, (a, b) => {
        expect(Object.keys(fuse(a, b))).toEqual(Object.keys(fuse(b, a)));
      }),
      { numRuns: 300 },
    );
  });

  it("P05 · R6.2 ties on confidence with different evidence fuse the same either way", () => {
    const tie = fc.record({
      a: fc.string({ minLength: 1, maxLength: 12 }),
      b: fc.string({ minLength: 1, maxLength: 12 }),
    });
    fc.assert(
      fc.property(tie, ({ a, b }) => {
        const make = (evidence: string) => ({
          ACCUSATION: { type: "ACCUSATION", confidence: 0.8, source: "llm", evidence, utteranceId: "u1" },
        }) as const;
        expect(fuse(make(a), make(b))).toEqual(fuse(make(b), make(a)));
      }),
      { numRuns: 300 },
    );
  });
});
