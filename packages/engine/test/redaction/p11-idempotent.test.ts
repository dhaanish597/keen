import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { redact, redactWindow } from "../../src/redaction/redact.ts";
import { anyString, card, email, ifsc, longRun, mixedText, noiseText, pan, splitWindow, upi } from "./arbitraries.ts";

const RUNS = { numRuns: 300 };

// Identifiers and runs glued to each other with no separator at all, so a replaced span can
// expose its neighbour as a whole word.
const glued = fc
  .array(fc.oneof(longRun, pan, ifsc, email, upi, card.map((c) => c.text), noiseText), { minLength: 2, maxLength: 5 })
  .map((parts) => parts.join(""));

describe("P11 idempotent", () => {
  test.prop([anyString], RUNS)("P11 · R6.1 redact(redact(s)) === redact(s) (any string)", (text) => {
    const once = redact(text);
    expect(redact(once)).toBe(once);
  });

  test.prop([fc.oneof(noiseText, longRun, email, upi, pan, ifsc, card.map((c) => c.text))], RUNS)(
    "P11 · R6.1 holds for noise, long runs, identifiers and cards",
    (text) => {
      const once = redact(text);
      expect(redact(once)).toBe(once);
    },
  );

  test.prop([mixedText], RUNS)("P11 · R6.1, R6.3 holds for mixed text", (text) => {
    const once = redact(text);
    expect(redact(once)).toBe(once);
  });

  test.prop([glued], RUNS)("P11 · R6.1, R6.4 holds when spans touch with no separator", (text) => {
    const once = redact(text);
    expect(redact(once)).toBe(once);
  });

  it("P11 · R6.1 regression: a PAN exposed by a replaced number (found by review, T4.1)", () => {
    expect(redact("1234567ABCDE1234F")).toBe("[NUM][PAN]");
    expect(redact(redact("1234567ABCDE1234F"))).toBe("[NUM][PAN]");
  });

  // Shrunk by P11 (seed 1639300449) against a one-pass variant of redact, used as a mutation
  // check that the property can fail. The digit stage cut the domain short and exposed an EMAIL.
  it("P11 · R6.1 regression: an EMAIL exposed by a replaced number (one-pass mutant)", () => {
    expect(redact(".@0.aa0000000000000")).toBe("[EMAIL][CARD]");
    expect(redact(redact(".@0.aa0000000000000"))).toBe("[EMAIL][CARD]");
  });
});

describe("P11 idempotent across a window", () => {
  const windows = fc.array(fc.oneof(anyString, glued), { minLength: 1, maxLength: 6 });

  test.prop([splitWindow], RUNS)("P11 · R7.5 redactWindow twice equals once (split runs)", (texts) => {
    const once = redactWindow(texts);
    expect(redactWindow(once)).toEqual(once);
  });

  test.prop([windows], RUNS)("P11 · R7.5 redactWindow twice equals once (any window)", (texts) => {
    const once = redactWindow(texts);
    expect(redactWindow(once)).toEqual(once);
  });
});
