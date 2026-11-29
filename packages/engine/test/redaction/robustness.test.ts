import { describe, expect, it } from "vitest";
import { escapeTranscript } from "../../src/redaction/escape.ts";
import { redact, redactWindow } from "../../src/redaction/redact.ts";
import { oracleMaxRun } from "./oracle.ts";

const SIZE = 100_000;
const repeat = (unit: string): string => unit.repeat(Math.ceil(SIZE / unit.length)).slice(0, SIZE);

// R1.4: every input is 100,000 characters and must finish inside the default 5 s Vitest timeout.
const adversarial: Record<string, string> = {
  "digit run": repeat("7"),
  "digit run with spaces": repeat("7 "),
  "digit run with hyphens": repeat("7-"),
  "native digit run": repeat("९"),
  "@ chain": repeat("@"),
  "local part and @ pairs": repeat("a@"),
  "dotted address chain": repeat("a.b@"),
  "@ with letters between": repeat("@a"),
  "one long local part": `${repeat("a")}@bank`,
  "one long domain": `a@${repeat("a.")}`,
  "one long handle": `a@${repeat("h")}`,
  "repeated nine": repeat("nine "),
  "repeated double nine": repeat("double nine "),
  "repeated tens word": repeat("ninety eight "),
  "repeated double": repeat("double "),
  "separators only": repeat(" - "),
  "PAN lookalike": repeat("ABCDE1234"),
  "IFSC lookalike": repeat("ABCD0"),
  "number then PAN": `1234567${repeat("ABCDE1234F ")}`,
  "lone surrogates": repeat("\ud800"),
  "unmatched brackets": repeat("[NUM"),
};

describe("robustness (R1.3, R1.4)", () => {
  for (const [name, text] of Object.entries(adversarial)) {
    it(`redact returns without throwing on ${name}`, () => {
      expect(text.length).toBeGreaterThanOrEqual(SIZE);
      const started = Date.now();
      const out = redact(text);
      expect(typeof out).toBe("string");
      expect(oracleMaxRun(out)).toBeLessThan(6);
      expect(Date.now() - started).toBeLessThan(4000);
    });
  }

  it("redactWindow and escapeTranscript cope with the same inputs", () => {
    const out = redactWindow(Object.values(adversarial).slice(0, 6));
    expect(out).toHaveLength(6);
    expect(typeof escapeTranscript(adversarial["@ chain"] ?? "")).toBe("string");
  });

  it("R1.3 handles the empty string and lone surrogates", () => {
    expect(redact("")).toBe("");
    expect(redact("\ud800")).toBe("\ud800");
    expect(redact("\udfff\ud800")).toBe("\udfff\ud800");
    expect(redactWindow([""])).toEqual([""]);
    expect(escapeTranscript("\ud800")).toBe("\ud800");
  });
});
