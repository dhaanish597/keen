import { describe, expect, it } from "vitest";
import { fc, test } from "@fast-check/vitest";
import { unifiedDiff } from "../src/diff.ts";
import { applyUnifiedDiff } from "./helpers/apply-diff.ts";
const lines = (n: number): string[] => Array.from({ length: n }, (_, i) => `  "phrase ${i}",`);
const text = (rows: readonly string[]): string => `${rows.join("\n")}\n`;
const PATH = "packages/engine/lexicon/X.json";
describe("unifiedDiff", () => {
  it("is empty for unchanged text", () => {
    expect(unifiedDiff(text(lines(10)), text(lines(10)), PATH)).toBe("");
  });
  it("writes the file header and a hunk header", () => {
    const base = lines(10);
    const diff = unifiedDiff(text(base), text([...base.slice(0, 5), "NEW", ...base.slice(5)]), PATH);
    expect(diff.split("\n").slice(0, 3)).toEqual([`--- a/${PATH}`, `+++ b/${PATH}`, "@@ -3,6 +3,7 @@"]);
    expect(diff).toContain("+NEW\n");
  });
  it.each([
    ["start", (b: string[]) => ["NEW", ...b]],
    ["middle", (b: string[]) => [...b.slice(0, 20), "NEW", ...b.slice(20)]],
    ["end", (b: string[]) => [...b, "NEW"]],
    ["start and end", (b: string[]) => ["A", ...b, "Z"]],
    ["a removal in the middle", (b: string[]) => [...b.slice(0, 7), ...b.slice(8)]],
    ["a replacement", (b: string[]) => b.map((l, i) => (i === 12 ? "CHANGED" : l))],
    ["two far-apart changes", (b: string[]) => [...b.slice(0, 2), "ONE", ...b.slice(2, 30), "TWO", ...b.slice(30)]],
  ])("applying the diff reproduces the target: %s", (_name, change) => {
    const base = lines(40);
    const target = change(base);
    const diff = unifiedDiff(text(base), text(target), PATH);
    expect(diff).not.toBe("");
    expect(applyUnifiedDiff(diff, text(base))).toBe(text(target));
  });
  it("keeps far-apart changes in separate hunks", () => {
    const base = lines(60);
    const diff = unifiedDiff(text(base), text([...base.slice(0, 1), "ONE", ...base.slice(1, 50), "TWO", ...base.slice(50)]), PATH);
    expect(diff.match(/^@@/gm)?.length).toBe(2);
  });
  it("handles 400-line files", () => {
    const base = lines(400);
    const target = [...base.slice(0, 199), "MID", ...base.slice(199), "END"];
    expect(applyUnifiedDiff(unifiedDiff(text(base), text(target), PATH), text(base))).toBe(text(target));
  });
  it("handles an empty file on either side", () => {
    expect(applyUnifiedDiff(unifiedDiff("", text(["a", "b"]), PATH), "")).toBe(text(["a", "b"]));
    expect(applyUnifiedDiff(unifiedDiff(text(["a", "b"]), "", PATH), text(["a", "b"]))).toBe("");
  });
});
describe("unifiedDiff property", () => {
  const rows = fc.array(fc.constantFrom("a", "b", "c", "d", "  x", ""), { maxLength: 30 });
  test.prop({ from: rows, to: rows }, { numRuns: 300 })("apply(diff(a, b), a) equals b", ({ from, to }) => {
    const a = from.length === 0 ? "" : text(from);
    const b = to.length === 0 ? "" : text(to);
    expect(applyUnifiedDiff(unifiedDiff(a, b, PATH), a)).toBe(b);
  });
});
