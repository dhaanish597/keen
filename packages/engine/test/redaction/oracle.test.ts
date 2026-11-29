import { describe, expect, it } from "vitest";
import { oracleMaxRun } from "./oracle.ts";

describe("oracleMaxRun", () => {
  it("R3.5 measures the benign phrases as shorter than 6", () => {
    const phrases: Record<string, number> = {
      "one minute": 1,
      "ek baar": 1,
      "do din mein": 1,
      "rendu naal": 1,
      "2 hours": 1,
      "fifty thousand rupees": 2,
      "twenty twenty six": 4, // twenty (2) + "twenty six" (2)
    };
    for (const [text, length] of Object.entries(phrases)) expect(oracleMaxRun(text), text).toBe(length);
  });

  it("R3.6 measures the dictated numbers as 6 or more", () => {
    const numbers: Record<string, number> = {
      "nine eight seven six five four": 6,
      "double nine eight seven six five": 6,
      "९८७६५४": 6,
      "௯௮௭௬௫௪": 6,
      "12345 67890": 10,
      "12-34-56": 6,
    };
    for (const [text, length] of Object.entries(numbers)) expect(oracleMaxRun(text), text).toBe(length);
  });

  it("R2.2 counts a tens word and a unit word as two digits together", () => {
    expect(oracleMaxRun("ninety eight ninety eight seven")).toBe(5);
    expect(oracleMaxRun("ninety eight ninety eight seven six")).toBe(6);
  });

  it("R2.4 gives no digits to a double or triple without a digit after it", () => {
    expect(oracleMaxRun("double")).toBe(0);
    expect(oracleMaxRun("double trouble 1 2")).toBe(2);
    expect(oracleMaxRun("triple 9")).toBe(3);
  });

  it("R3.6 lets letters and ! break a run", () => {
    expect(oracleMaxRun("123a456")).toBe(3);
    expect(oracleMaxRun("123!456")).toBe(3);
    expect(oracleMaxRun("123 - 456")).toBe(6);
  });

  it("R2.3 ignores digit words inside longer tokens", () => {
    expect(oracleMaxRun("someone dono nine's")).toBe(0);
  });

  it("R2.5 ends a run at hundred, thousand, lakh and crore", () => {
    expect(oracleMaxRun("12 hundred 34 lakh 56")).toBe(2);
  });

  it("handles empty text and lone surrogates", () => {
    expect(oracleMaxRun("")).toBe(0);
    expect(oracleMaxRun("\ud800 12")).toBe(2);
  });
});
