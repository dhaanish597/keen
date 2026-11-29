import { describe, expect, it } from "vitest";
import { lineParts } from "./line-parts.ts";
import { lineTime } from "./line-time.ts";
describe("lineParts", () => {
  it("makes each redaction token its own piece and leaves the words alone", () => {
    const parts = lineParts("account [NUM] and upi [UPI] ok");
    expect(parts.map((p) => p.text)).toEqual(["account ", "[NUM]", " and upi ", "[UPI]", " ok"]);
    expect(parts.map((p) => p.token)).toEqual([false, true, false, true, false]);
  });
  it("marks only the pressure span", () => {
    const parts = lineParts("you must act now sir", { start: 9, end: 16 });
    expect(parts.filter((p) => p.pressure).map((p) => p.text).join("")).toBe("act now");
    expect(parts.map((p) => p.text).join("")).toBe("you must act now sir");
  });
  it("returns no piece for an empty line", () => {
    expect(lineParts("")).toEqual([]);
  });
});
describe("lineTime", () => {
  it("reads a small value as minutes and seconds", () => {
    expect(lineTime(0)).toBe("00:00");
    expect(lineTime(75_900)).toBe("01:15");
  });
  it("reads an epoch value as a clock time", () => {
    expect(lineTime(1_800_000_000_000)).toMatch(/^\d\d:\d\d:\d\d$/);
  });
  it("never shows NaN or undefined", () => {
    expect(lineTime(Number.NaN)).toBe("--:--");
    expect(lineTime(-1)).toBe("--:--");
  });
});
