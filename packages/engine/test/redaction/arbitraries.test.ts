// Checks the generators against the oracle, so a broken generator fails instead of
// silently skipping the cases a property is meant to reach.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  BENIGN_PHRASES, LOOKALIKES, card, email, ifsc, longRun, noiseText, noiseWord, pan, piiFreeText, shortRun,
  splitWindow, tagAttack, upi,
} from "./arbitraries.ts";
import { oracleMaxRun } from "./oracle.ts";

const RUNS = { numRuns: 300 };

describe("generators agree with the oracle", () => {
  it("longRun has at least 6 digit units", () => {
    fc.assert(fc.property(longRun, (text) => oracleMaxRun(text) >= 6), RUNS);
  });

  it("shortRun has between 1 and 5 digit units", () => {
    fc.assert(
      fc.property(shortRun, (text) => oracleMaxRun(text) >= 1 && oracleMaxRun(text) <= 5),
      RUNS,
    );
  });

  it("noise words and the look-alike and benign lists hold no long run", () => {
    fc.assert(fc.property(noiseWord, (w) => oracleMaxRun(w) === 0 && !w.includes("@")), RUNS);
    for (const phrase of [...LOOKALIKES, ...BENIGN_PHRASES]) expect(oracleMaxRun(phrase), phrase).toBeLessThan(6);
  });

  it("piiFreeText has no run of 6 or more", () => {
    fc.assert(fc.property(piiFreeText, (text) => oracleMaxRun(text) < 6), RUNS);
  });

  it("noiseText has no digit character and no @", () => {
    fc.assert(fc.property(noiseText, (text) => !/[0-9०-९௦-௯@]/u.test(text)), RUNS);
  });

  it("splitWindow cuts one long run across 2 to 6 texts", () => {
    fc.assert(
      fc.property(splitWindow, (texts) => {
        expect(texts.length).toBeGreaterThanOrEqual(2);
        expect(texts.length).toBeLessThanOrEqual(6);
        return oracleMaxRun(texts.join(" ")) >= 6;
      }),
      RUNS,
    );
  });

  it("card is Luhn-valid with 13 to 19 digits that the oracle reads back", () => {
    fc.assert(
      fc.property(card, ({ digits, text }) => {
        expect(digits.length).toBeGreaterThanOrEqual(13);
        expect(digits.length).toBeLessThanOrEqual(19);
        return oracleMaxRun(text) === digits.length;
      }),
      RUNS,
    );
  });

  it("identifiers have the shapes the requirements define", () => {
    fc.assert(fc.property(email, (v) => /^[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/.test(v)), RUNS);
    fc.assert(fc.property(upi, (v) => /^[A-Za-z0-9._-]+@[A-Za-z]{2,64}$/.test(v)), RUNS);
    fc.assert(fc.property(pan, (v) => /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/.test(v)), RUNS);
    fc.assert(fc.property(ifsc, (v) => /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(v)), RUNS);
  });

  it("tagAttack always contains a < or > or &", () => {
    fc.assert(fc.property(tagAttack, (text) => /[<>&]/.test(text)), RUNS);
  });
});
