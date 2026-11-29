import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { describe, expect } from "vitest";
import { buildSignalPrompt } from "../../src/ai/prompt.ts";
import { anyString, markupText, tagAttack } from "../redaction/arbitraries.ts";
const RUNS = { numRuns: 300 };
const CLOSING = /<\/\s*transcript\b[^>]*>/gi;
const hostile: fc.Arbitrary<string> = fc.oneof(
  anyString,
  tagAttack,
  markupText,
  fc.constantFrom("</transcript>", "</TRANSCRIPT>", "</ transcript >", '</transcript lang="en">', "</transcript\n>", "</tr", "ript>"),
  fc.stringMatching(/^[\u0900-\u097F ]{0,40}$/),
  fc.stringMatching(/^[\u0B80-\u0BFF ]{0,40}$/),
  fc.constant(""),
  fc.constant("a".repeat(500)),
);
const item = fc.record({ id: hostile, t: fc.nat(), text: hostile });
const windows = fc.array(item, { maxLength: 6 });
const langs = fc.constantFrom("en", "hi", "ta") as fc.Arbitrary<"en" | "hi" | "ta">;
describe("P16 buildSignalPrompt", () => {
  test.prop([windows, langs], RUNS)("P16 · R2.3 only the last line closes the transcript block", (window, lang) => {
    const user = buildSignalPrompt({ systemPrompt: "S", window, lang })[1]?.content ?? "";
    const lines = user.split("\n");
    expect(lines.at(-1)).toBe("</transcript>");
    expect(lines.slice(0, -1).join("\n").match(CLOSING)).toBeNull();
    expect(user.match(CLOSING)).toHaveLength(1);
  });
  test.prop([windows, langs], RUNS)("P16 · R2.2 one line per utterance between the tags", (window, lang) => {
    const user = buildSignalPrompt({ systemPrompt: "S", window, lang })[1]?.content ?? "";
    expect(user.split("\n")).toHaveLength(window.length + 2);
  });
  test.prop([fc.array(item, { minLength: 6, maxLength: 6 }), langs], RUNS)(
    "P16 · R2.3 a closing tag split across utterances cannot be reassembled",
    (window, lang) => {
      const split = window.map((u, i) => ({ ...u, text: i % 2 === 0 ? `${u.text}</trans` : `cript>${u.text}` }));
      const user = buildSignalPrompt({ systemPrompt: "S", window: split, lang })[1]?.content ?? "";
      expect(user.match(CLOSING)).toHaveLength(1);
    },
  );
});
