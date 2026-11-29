import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fuse, fuseAll } from "../../src/fusion.ts";
import { fusedSet, session, signalList } from "./arbitraries.ts";
import { SESSION_ID, runSession } from "./session-helpers.ts";
import { initialState, step } from "../../src/step.ts";
import { FIXTURE_CONFIG } from "./fixtures/lexicon.ts";

describe("P06 · R6.3 fusion is idempotent", () => {
  it("P06 · R6.3 fuse(a, a) deep-equals a", () => {
    fc.assert(
      fc.property(fusedSet, (a) => {
        expect(fuse(a, a)).toEqual(a);
      }),
      { numRuns: 300 },
    );
  });

  it("P06 · R6.3 fuseAll([...xs, ...xs]) deep-equals fuseAll(xs)", () => {
    fc.assert(
      fc.property(signalList, (xs) => {
        expect(fuseAll([...xs, ...xs])).toEqual(fuseAll(xs));
      }),
      { numRuns: 300 },
    );
  });

  it("P06 · R6.3 fuseAll does not depend on the order or duplication of its input", () => {
    fc.assert(
      fc.property(signalList, (xs) => {
        expect(fuseAll([...xs].reverse())).toEqual(fuseAll(xs));
      }),
      { numRuns: 300 },
    );
  });

  it("P06 · R6.4 a step repeated with the same input returns the same verdict and fused set", () => {
    fc.assert(
      fc.property(session, fc.nat(), (inputs, cut) => {
        const prefix = inputs.slice(0, cut % inputs.length);
        const last = inputs[prefix.length];
        if (last === undefined) return;
        const before = runSession(prefix).at(-1)?.state;
        const first = step(before ?? initialState(SESSION_ID), last, FIXTURE_CONFIG);
        const again = step(first.state, last, FIXTURE_CONFIG);
        expect(again.verdict).toEqual(first.verdict);
        expect(again.state.fused).toEqual(first.state.fused);
        expect(again.state.stage).toBe(first.state.stage);
        expect(again.events).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});
