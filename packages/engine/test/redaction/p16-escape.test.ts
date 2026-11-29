import { test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { escapeTranscript } from "../../src/redaction/escape.ts";
import { anyString, markupText, tagAttack } from "./arbitraries.ts";

const RUNS = { numRuns: 300 };

// Reverses the three entities in the reverse order of escaping.
const unescape = (text: string): string => text.replaceAll("&gt;", ">").replaceAll("&lt;", "<").replaceAll("&amp;", "&");
const CLOSING_TAG = /<\s*\/\s*transcript\s*>/i;

describe("P16 escaped transcript text", () => {
  test.prop([anyString], RUNS)("P16 · R8.3 contains no < or > for any string", (text) => {
    const escaped = escapeTranscript(text);
    expect(escaped).not.toContain("<");
    expect(escaped).not.toContain(">");
  });

  test.prop([anyString], RUNS)("P16 · R8.2 round-trips, so nothing else changed", (text) => {
    expect(unescape(escapeTranscript(text))).toBe(text);
  });

  test.prop([tagAttack, markupText], RUNS)("P16 · R8.3 no closing transcript tag survives", (attack, markup) => {
    for (const text of [attack, markup, `${markup}${attack}${markup}`]) {
      expect(escapeTranscript(text)).not.toMatch(CLOSING_TAG);
    }
  });
});
