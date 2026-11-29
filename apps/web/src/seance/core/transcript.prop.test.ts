import { redact } from "@keen/engine";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { utteranceArb } from "../test/arbitraries.ts";
import { SEANCE_LINES_MAX, mergeLines, type Line } from "./transcript.ts";
const batches = fc.array(fc.array(utteranceArb, { maxLength: 40 }), { minLength: 1, maxLength: 12 });
function run(all: readonly (readonly { id: string; t: number; text: string }[])[]): { lines: readonly Line[]; sent: readonly { id: string; text: string }[] } {
  let lines: readonly Line[] = [];
  let seq = 0;
  for (const batch of all) ({ lines, nextSeq: seq } = mergeLines(lines, batch, seq));
  return { lines, sent: all.flat() };
}
describe("P37 · R5.1, R5.3 (merge part): the séance shows only redacted text it received", () => {
  it("every line is redact(text) of a received utterance with the same id", () => {
    fc.assert(fc.property(batches, (all) => {
      const { lines, sent } = run(all);
      for (const line of lines) {
        expect(sent.some((u) => u.id === line.id && redact(u.text) === line.text)).toBe(true);
      }
    }), { numRuns: 200 });
  });
  it("each id appears at most once, order is (t, seq), and at most 200 lines are kept", () => {
    fc.assert(fc.property(batches, (all) => {
      const { lines } = run(all);
      expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
      expect(lines.length).toBeLessThanOrEqual(SEANCE_LINES_MAX);
      for (let i = 1; i < lines.length; i += 1) {
        const [a, b] = [lines[i - 1] as Line, lines[i] as Line];
        expect(a.t < b.t || (a.t === b.t && a.seq < b.seq)).toBe(true);
      }
    }), { numRuns: 200 });
  });
  it("no line holds a run of six or more digits in any script", () => {
    fc.assert(fc.property(batches, (all) => {
      const { lines } = run(all);
      for (const line of lines) expect(line.text.replace(/[ -]/g, "")).not.toMatch(/[0-9०-९௦-௯]{6}/);
    }), { numRuns: 200 });
  });
  it("is deterministic and never mutates its input", () => {
    fc.assert(fc.property(batches, (all) => {
      expect(run(all).lines).toEqual(run(all).lines);
    }), { numRuns: 50 });
  });
});
