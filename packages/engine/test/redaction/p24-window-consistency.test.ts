import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { redact, redactWindow } from "../../src/redaction/redact.ts";
import { mixedText, noiseWord } from "./arbitraries.ts";

const RUNS = { numRuns: 300 };

// The first and last token of each text is a noise word, so no digit run can cross a boundary.
const guarded = fc
  .tuple(noiseWord, mixedText, noiseWord)
  .map(([first, middle, last]) => `${first} ${middle} ${last}`);
const windows = fc.array(guarded, { minLength: 1, maxLength: 6 });

describe("P24 window consistency", () => {
  test.prop([windows], RUNS)("P24 · R7.4 with no run across a boundary, redactWindow(w) equals w.map(redact)", (texts) => {
    expect(redactWindow(texts)).toEqual(texts.map(redact));
  });

  test.prop([windows], RUNS)("P24 · R7.3 the window keeps its length and order of empty and full texts", (texts) => {
    const out = redactWindow([...texts, ""]);
    expect(out).toHaveLength(texts.length + 1);
    expect(out[texts.length]).toBe("");
  });
});
