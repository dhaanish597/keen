import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { redact } from "../../src/redaction/redact.ts";
import { anyString, longRun, mixedText, noiseText } from "./arbitraries.ts";
import { oracleMaxRun } from "./oracle.ts";

const RUNS = { numRuns: 300 };
const embedded = fc.tuple(noiseText, longRun, noiseText).map(([a, run, b]) => `${a} ${run} ${b}`);

describe("P10 digit runs", () => {
  test.prop([anyString], RUNS)("P10 · R3.1 no run of ≥ 6 digit units survives (any string)", (text) => {
    expect(oracleMaxRun(redact(text))).toBeLessThan(6);
  });

  test.prop([embedded], RUNS)("P10 · R3.1 a long run inside noise is replaced", (text) => {
    expect(oracleMaxRun(text)).toBeGreaterThanOrEqual(6); // the generator really made a run
    const out = redact(text);
    expect(oracleMaxRun(out)).toBeLessThan(6);
    expect(out).toMatch(/\[(NUM|CARD)\]/);
  });

  test.prop([mixedText], RUNS)("P10 · R2.1, R2.2, R3.3 no long run survives in mixed text", (text) => {
    expect(oracleMaxRun(redact(text))).toBeLessThan(6);
  });
});
