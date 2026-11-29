import { describe, expect, it } from "vitest";
import { borderPx, motionFor, scaleFor } from "./escalation.ts";
describe("escalation (R7.4, R7.5, R7.6)", () => {
  it("draws the border 0, 2, 4, 6, 8 px at stages 0 to 4, and the 16 px mourning border at 5", () => {
    expect([0, 1, 2, 3, 4, 5].map((s) => borderPx(s as 0))).toEqual([0, 2, 4, 6, 8, 16]);
  });
  it("adds 10% of text at stage 4 and after, on top of calm mode's 25%", () => {
    expect(scaleFor(false, 3)).toBe(1);
    expect(scaleFor(false, 4)).toBeCloseTo(1.1);
    expect(scaleFor(true, 2)).toBe(1.25);
    expect(scaleFor(true, 4)).toBeCloseTo(1.375);
  });
  it("moves one thing, the border, and nothing in calm mode or under reduced motion", () => {
    expect(motionFor({ calm: false, reduced: false })).toBe("border");
    expect(motionFor({ calm: true, reduced: false })).toBe("none");
    expect(motionFor({ calm: false, reduced: true })).toBe("none");
  });
});
