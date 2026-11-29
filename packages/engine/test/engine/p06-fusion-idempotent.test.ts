import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fuse, fuseAll } from "../../src/fusion.ts";
import { fusedSet, signalList } from "./arbitraries.ts";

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
});
