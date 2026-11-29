import { describe, expect, test } from "vitest";
import { contrastRatio, parseHex, relativeLuminance } from "./contrast.ts";
describe("contrastRatio (WCAG 2.2 reference values)", () => {
  test("black on white is 21:1 and the ratio is symmetric", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
  });
  test("a colour on itself is 1:1", () => {
    expect(contrastRatio("#4a3a22", "#4a3a22")).toBeCloseTo(1, 5);
  });
  test("#767676 on white is the known 4.54:1 AA boundary", () => {
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });
  test("the unlit lamp fill on bakelite is the 1.78:1 recorded in the design", () => {
    expect(contrastRatio("#4a3a22", "#0e0c0a")).toBeCloseTo(1.78, 2);
  });
  test("the keen action with paper text on keen-fill is 6.06:1, below the 7:1 the card needs", () => {
    expect(contrastRatio("#faf6ee", "#b3261e")).toBeCloseTo(6.06, 2);
  });
  test("luminance of black is 0 and of white is 1", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#ffffff")).toBeCloseTo(1, 10);
  });
  test("parseHex rejects anything that is not #rrggbb", () => {
    expect(parseHex("#0E0c0A")).toEqual([14, 12, 10]);
    expect(() => parseHex("#fff")).toThrow();
    expect(() => parseHex("red")).toThrow();
  });
});
