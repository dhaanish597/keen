// Toolchain smoke test: proves Vitest and fast-check are wired before any
// spec work starts. Spec properties (P01-P13) replace nothing here.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { ENGINE_VERSION } from "../src/index.ts";

describe("engine toolchain", () => {
  it("exposes a semver version", () => {
    expect(ENGINE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("runs fast-check with shrinking", () => {
    const result = fc.check(
      fc.property(fc.integer({ min: 0, max: 1000 }), (n) => n < 500),
      { seed: 20261129 },
    );
    expect(result.failed).toBe(true);
    expect(result.counterexample).toEqual([500]);
  });
});
