import { describe, expect, it } from "vitest";
import { REDACTION_CONFIG } from "../../src/redaction/config.ts";
import { scanUnits } from "../../src/redaction/units.ts";

function digits(text: string): string[] {
  return scanUnits(text, REDACTION_CONFIG).map((unit) => unit.digits);
}

describe("scanUnits", () => {
  it("R2.1 reads ASCII, Devanagari and Tamil digit characters one unit each", () => {
    expect(digits("12a")).toEqual(["1", "2"]);
    expect(digits("९८७")).toEqual(["9", "8", "7"]);
    expect(digits("௯௮௭")).toEqual(["9", "8", "7"]);
    expect(digits("1९௭")).toEqual(["1", "9", "7"]);
  });

  it("R2.1 records offsets of each unit", () => {
    const units = scanUnits("ab 12", REDACTION_CONFIG);
    expect(units.map((u) => [u.start, u.end])).toEqual([
      [3, 4],
      [4, 5],
    ]);
  });

  it("R2.2 reads digit words case-insensitively in Latin script", () => {
    expect(digits("Nine NINE nInE")).toEqual(["9", "9", "9"]);
    expect(digits("oh zero")).toEqual(["0", "0"]);
  });

  it("R2.2 reads Hindi and Tamil words in native and romanised script", () => {
    expect(digits("नौ nau EK ஒன்பது onbadhu")).toEqual(["9", "9", "1", "9", "9"]);
  });

  it("R2.2 reads teens and lone tens words as one unit of two digits", () => {
    expect(digits("fifteen")).toEqual(["15"]);
    expect(digits("ninety")).toEqual(["90"]);
    expect(digits("Twenty")).toEqual(["20"]);
  });

  it("R2.3 ignores a digit word that is only part of a longer token", () => {
    expect(digits("someone")).toEqual([]);
    expect(digits("often")).toEqual([]);
    expect(digits("dono")).toEqual([]);
    expect(digits("nine's")).toEqual([]);
    expect(digits("nines")).toEqual([]);
  });

  it("R2.3 treats ! ? : ; quotes brackets and the danda as word boundaries", () => {
    expect(digits("nine!")).toEqual(["9"]);
    expect(digits("नौ।")).toEqual(["9"]);
    expect(digits('"nine"')).toEqual(["9"]);
    expect(digits("[nine]")).toEqual(["9"]);
    expect(digits("nine?eight:seven;six")).toEqual(["9", "8", "7", "6"]);
  });

  it("R2.2 joins a tens word and a unit word into one unit of two digits", () => {
    const units = scanUnits("ninety eight", REDACTION_CONFIG);
    expect(units.map((u) => [u.digits, u.start, u.end])).toEqual([["98", 0, 12]]);
    expect(digits("Twenty-One")).toEqual(["21"]);
    expect(digits("ninety   eight")).toEqual(["98"]);
  });

  it("R2.2 does not join a tens word with a unit word across a non-separator", () => {
    expect(digits("ninety! eight")).toEqual(["90", "8"]);
  });

  it("R2.2 does not join a tens word with zero, oh or a teen", () => {
    expect(digits("ninety zero")).toEqual(["90", "0"]);
    expect(digits("twenty fifteen")).toEqual(["20", "15"]);
  });

  it("R2.2 reads double and triple before a single digit word or character", () => {
    expect(digits("double nine")).toEqual(["99"]);
    expect(digits("Triple eight")).toEqual(["888"]);
    expect(digits("double 9")).toEqual(["99"]);
    expect(digits("double ९")).toEqual(["99"]);
    expect(digits("triple nau")).toEqual(["999"]);
    expect(digits("double oh")).toEqual(["00"]);
  });

  it("R2.4 gives no unit to a double or triple that is not followed by a digit", () => {
    expect(digits("double")).toEqual([]);
    expect(digits("double trouble")).toEqual([]);
    expect(digits("triple, fine")).toEqual([]);
    expect(digits("double!")).toEqual([]);
    expect(digits("double! nine")).toEqual(["9"]);
    expect(digits("double 98")).toEqual(["9", "8"]);
    expect(digits("double fifteen")).toEqual(["15"]);
    expect(digits("double double nine")).toEqual(["99"]);
  });

  it("R2.5 gives no unit to hundred, thousand, lakh, crore or Tamil numeral signs", () => {
    for (const word of ["hundred", "thousand", "lakh", "crore", "௰", "௱", "௲"]) {
      expect(digits(word), word).toEqual([]);
    }
  });

  it("R2.5 gives no unit to Hindi and Tamil tens words", () => {
    for (const word of ["bees", "tees", "पचास", "இருபது", "pachaas"]) expect(digits(word), word).toEqual([]);
  });

  it("returns no units for empty and lone-surrogate text", () => {
    expect(digits("")).toEqual([]);
    expect(digits("\ud800")).toEqual([]);
    expect(digits("\ud8001\udc00")).toEqual(["1"]);
  });
});
