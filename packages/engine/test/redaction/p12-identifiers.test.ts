import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { redact } from "../../src/redaction/redact.ts";
import { card, email, ifsc, pan, upi, wordText } from "./arbitraries.ts";

const RUNS = { numRuns: 300 };

// The identifier sits between two noise texts, separated by spaces (word boundaries).
function embed(identifier: fc.Arbitrary<string>): fc.Arbitrary<{ id: string; text: string }> {
  return fc.tuple(wordText, identifier, wordText).map(([a, id, b]) => ({ id, text: `${a} ${id} ${b}` }));
}

describe("P12 typed identifiers", () => {
  test.prop([embed(email)], RUNS)("P12 · R5.1 an EMAIL never survives and becomes [EMAIL]", ({ id, text }) => {
    const out = redact(text);
    expect(out).not.toContain(id);
    expect(out).toContain("[EMAIL]");
  });

  test.prop([embed(upi)], RUNS)("P12 · R5.2 a UPI ID never survives and becomes [UPI]", ({ id, text }) => {
    const out = redact(text);
    expect(out).not.toContain(id);
    expect(out).toContain("[UPI]");
  });

  test.prop([embed(pan)], RUNS)("P12 · R5.3 a PAN never survives and becomes [PAN]", ({ id, text }) => {
    const out = redact(text);
    expect(out).not.toContain(id);
    expect(out).toContain("[PAN]");
  });

  test.prop([embed(ifsc)], RUNS)("P12 · R5.4, R5.5 an IFSC never survives and becomes [IFSC]", ({ id, text }) => {
    const out = redact(text);
    expect(out).not.toContain(id);
    expect(out).toContain("[IFSC]");
  });


  test.prop([embed(card.map((c) => c.text))], RUNS)(
    "P12 · R4.1 a Luhn-valid card number becomes [CARD] (plain, grouped, spoken, native digits)",
    ({ id, text }) => {
      const out = redact(text);
      expect(out).not.toContain(id);
      expect(out).toContain("[CARD]");
    },
  );
});
