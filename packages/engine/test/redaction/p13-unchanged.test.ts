import { test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { redact } from "../../src/redaction/redact.ts";
import { anyString, piiFreeText } from "./arbitraries.ts";
import { oracleMaxRun } from "./oracle.ts";

const RUNS = { numRuns: 300 };

// The patterns of R5.3 and R5.4, written out again here so the check does not use src/.
const PAN = /(?<![A-Za-z0-9_])[A-Za-z]{5}[0-9]{4}[A-Za-z](?![A-Za-z0-9_])/;
const IFSC = /(?<![A-Za-z0-9_])[A-Za-z]{4}0[A-Za-z0-9]{6}(?![A-Za-z0-9_])/;
const isPiiFree = (text: string): boolean =>
  oracleMaxRun(text) < 6 && !text.includes("@") && !PAN.test(text) && !IFSC.test(text);

describe("P13 PII-free text is unchanged", () => {
  test.prop([piiFreeText], RUNS)("P13 · R6.2, R2.3, R2.4, R2.6, R3.2 generated PII-free text is unchanged", (text) => {
    expect(isPiiFree(text)).toBe(true); // the generator really made PII-free text
    expect(redact(text)).toBe(text);
  });

  test.prop([anyString.filter(isPiiFree)], RUNS)("P13 · R1.5, R6.2 any PII-free string is unchanged", (text) => {
    expect(redact(text)).toBe(text);
  });
});
