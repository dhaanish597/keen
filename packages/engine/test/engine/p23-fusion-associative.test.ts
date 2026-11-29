import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fuse } from "../../src/fusion.ts";
import { fusedSet } from "./arbitraries.ts";

describe("P23 · R6.3 fusion is associative", () => {
  it("P23 · R6.3 fuse(fuse(a, b), c) deep-equals fuse(a, fuse(b, c))", () => {
    fc.assert(
      fc.property(fusedSet, fusedSet, fusedSet, (a, b, c) => {
        expect(fuse(fuse(a, b), c)).toEqual(fuse(a, fuse(b, c)));
      }),
      { numRuns: 300 },
    );
  });
});
