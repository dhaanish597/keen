import { describe, expect, it } from "vitest";
import { formatMmSs } from "./format.ts";

describe("formatMmSs", () => {
  it("pads minutes and seconds", () => {
    expect(formatMmSs(0)).toBe("00:00");
    expect(formatMmSs(9_000)).toBe("00:09");
    expect(formatMmSs(65_000)).toBe("01:05");
  });
  it("rounds down to whole seconds", () => {
    expect(formatMmSs(59_999)).toBe("00:59");
  });
  it("keeps counting minutes past an hour", () => {
    expect(formatMmSs(3_725_000)).toBe("62:05");
  });
  it("clamps negative and non-finite input to zero", () => {
    expect(formatMmSs(-5_000)).toBe("00:00");
    expect(formatMmSs(Number.NaN)).toBe("00:00");
    expect(formatMmSs(Number.POSITIVE_INFINITY)).toBe("00:00");
  });
});
