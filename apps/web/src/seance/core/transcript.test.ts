import { describe, expect, it } from "vitest";
import { SEANCE_LINES_MAX, mergeLines, type Line } from "./transcript.ts";
const u = (id: string, t: number, text: string) => ({ id, t, text });
describe("mergeLines (seance-view R5.1, R5.3)", () => {
  it("adds lines in arrival order with a running sequence number", () => {
    const out = mergeLines([], [u("a", 1, "hello"), u("b", 2, "bank")], 0);
    expect(out.lines).toEqual([{ id: "a", t: 1, seq: 0, text: "hello" }, { id: "b", t: 2, seq: 1, text: "bank" }]);
    expect(out.nextSeq).toBe(2);
  });
  it("keeps the first copy of a duplicate id, within a batch and across batches", () => {
    const first = mergeLines([], [u("a", 1, "one"), u("a", 1, "two")], 0);
    expect(first.lines.map((l) => l.text)).toEqual(["one"]);
    const second = mergeLines(first.lines, [u("a", 9, "three")], first.nextSeq);
    expect(second.lines).toEqual(first.lines);
    expect(second.nextSeq).toBe(first.nextSeq);
  });
  it("orders by t, then by arrival", () => {
    const first = mergeLines([], [u("b", 5, "b"), u("a", 1, "a")], 0);
    expect(first.lines.map((l) => l.id)).toEqual(["a", "b"]);
    const second = mergeLines(first.lines, [u("c", 5, "c"), u("d", 0, "d")], first.nextSeq);
    expect(second.lines.map((l) => l.id)).toEqual(["d", "a", "b", "c"]);
  });
  it("re-redacts: a digit run that reached the page is hidden again", () => {
    const out = mergeLines([], [u("a", 1, "my number is 9876543210 and ९८७६५४३२१०")], 0);
    expect(out.lines[0]?.text).not.toMatch(/\d{6}|[०-९]{6}/);
    expect(out.lines[0]?.text).toContain("[NUM]");
  });
  it("keeps the newest 200 lines and drops the oldest", () => {
    const batch = Array.from({ length: SEANCE_LINES_MAX + 25 }, (_, i) => u(`id${i}`, i, `line ${i}`));
    const out = mergeLines([], batch, 0);
    expect(out.lines).toHaveLength(SEANCE_LINES_MAX);
    expect(out.lines[0]?.id).toBe("id25");
    expect(out.lines.at(-1)?.id).toBe(`id${SEANCE_LINES_MAX + 24}`);
  });
  it("does not change the lines it was given", () => {
    const lines: readonly Line[] = [{ id: "a", t: 1, seq: 0, text: "x" }];
    const copy = JSON.stringify(lines);
    mergeLines(lines, [u("b", 0, "y")], 1);
    expect(JSON.stringify(lines)).toBe(copy);
  });
  it("renders markup as plain text: it keeps the characters and never builds HTML", () => {
    const out = mergeLines([], [u("a", 1, "<img src=x onerror=alert(1)>")], 0);
    expect(out.lines[0]?.text).toBe("<img src=x onerror=alert(1)>");
  });
});
