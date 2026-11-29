import { describe, expect, it } from "vitest";
import { EngineConfigError } from "../../src/errors.ts";
import { parseRedactionConfig, REDACTION_CONFIG } from "../../src/redaction/config.ts";

// A small valid sample. The bundled file is checked separately below.
const sample = {
  version: 1,
  review: "pending",
  minDigitRun: 6,
  card: { minDigits: 13, maxDigits: 19 },
  units: {
    en: { zero: 0, oh: 0, one: 1, nine: 9 },
    hi: { ek: 1, do: 2, नौ: 9 },
    ta: { onnu: 1, rendu: 2, ஒன்பது: 9 },
  },
  teens: { ten: "10", fifteen: "15" },
  tens: { twenty: 2, ninety: 9 },
  multipliers: { double: 2, triple: 3 },
};

interface Raw {
  minDigitRun: unknown;
  card: { minDigits: unknown; maxDigits: unknown };
  units: Record<"en" | "hi" | "ta", Record<string, unknown>>;
  teens: Record<string, unknown>;
  tens: Record<string, unknown>;
  multipliers: Record<string, unknown>;
}

function clone(): Raw {
  return JSON.parse(JSON.stringify(sample)) as Raw;
}

function failure(raw: unknown): EngineConfigError {
  try {
    parseRedactionConfig(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(EngineConfigError);
    return error as EngineConfigError;
  }
  throw new Error("expected parseRedactionConfig to throw");
}

describe("redaction config schema", () => {
  it("R9.1 parses a valid sample", () => {
    const config = parseRedactionConfig(sample);
    expect(config.minDigitRun).toBe(6);
    expect(config.units.hi["नौ"]).toBe(9);
  });

  it("R9.3 rejects an empty word and names the path", () => {
    const raw = clone();
    raw.units.en[""] = 1;
    expect(failure(raw).path).toMatch(/^units\.en/);
  });

  it("R9.3 rejects a word that contains a separator", () => {
    for (const bad of ["ni ne", "ni-ne", "nine!", "नौ।", "ni\u00a0ne"]) {
      const raw = clone();
      raw.units.en[bad] = 9;
      expect(failure(raw).path, bad).toMatch(/^units\.en/);
    }
  });

  it("R9.3 rejects a word listed twice with different values", () => {
    const raw = clone();
    raw.units.hi.nine = 8; // same word as en "nine" (9)
    const error = failure(raw);
    expect(error.path).toMatch(/^units\./);
  });

  it("R9.3 rejects the same word in different categories", () => {
    const raw = clone();
    raw.tens.one = 2;
    expect(failure(raw).path).toBe("tens.one");
  });

  it("R9.3 rejects case variants with different values", () => {
    const raw = clone();
    raw.units.en.Nine = 8;
    expect(failure(raw).path).toMatch(/^units\.en/);
  });

  it("R9.3 accepts a word repeated with the same value", () => {
    const raw = clone();
    raw.units.hi.nine = 9;
    expect(() => parseRedactionConfig(raw)).not.toThrow();
  });

  it("R3.4 rejects minDigitRun other than 6", () => {
    const raw = clone();
    raw.minDigitRun = 5;
    expect(failure(raw).path).toBe("minDigitRun");
  });

  it("R4.3 rejects card bounds other than 13 and 19", () => {
    const raw = clone();
    raw.card.maxDigits = 20;
    expect(failure(raw).path).toBe("card.maxDigits");
    const other = clone();
    other.card.minDigits = 12;
    expect(failure(other).path).toBe("card.minDigits");
  });

  it("R9.2 names the file and path but never the value", () => {
    const raw = clone();
    raw.minDigitRun = 987654;
    const error = failure(raw);
    expect(error.file).toBe("lexicon/redaction.json");
    expect(error.message).toContain("minDigitRun");
    expect(error.message).not.toContain("987654");
  });

  it("R9.2 rejects a non-object root", () => {
    expect(failure(null).path).toBe("");
    expect(failure("x").path).toBe("");
  });
});

describe("bundled lexicon/redaction.json", () => {
  const bundled = REDACTION_CONFIG;
  const en = ["zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

  it("R9.1 is parsed when the module loads and stays pending review", () => {
    expect(bundled.version).toBe(1);
    expect(bundled.review).toBe("pending");
  });

  it("R2.2 lists English zero to nine and oh with the right values", () => {
    for (const [index, word] of en.entries()) {
      expect(bundled.units.en[word], word).toBe(Math.max(0, index - 1));
    }
    expect(bundled.units.en.oh).toBe(0);
  });

  it("R2.2 lists English teens, tens, double and triple", () => {
    const teens = ["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
    for (const [index, word] of teens.entries()) expect(bundled.teens[word], word).toBe(String(10 + index));
    const tens = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
    for (const [index, word] of tens.entries()) expect(bundled.tens[word], word).toBe(index + 2);
    expect(bundled.multipliers).toMatchObject({ double: 2, triple: 3 });
  });

  it("R2.2 lists Hindi zero to nine in Devanagari and romanised spellings", () => {
    const devanagari = ["शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ"];
    const romanised = ["shunya", "ek", "do", "teen", "chaar", "paanch", "chhe", "saat", "aath", "nau"];
    for (const [value, word] of devanagari.entries()) expect(bundled.units.hi[word], word).toBe(value);
    for (const [value, word] of romanised.entries()) expect(bundled.units.hi[word], word).toBe(value);
  });

  it("R2.2 lists Tamil zero to nine in Tamil script and romanised spellings", () => {
    const tamil = ["பூஜ்யம்", "ஒன்று", "இரண்டு", "மூன்று", "நான்கு", "ஐந்து", "ஆறு", "ஏழு", "எட்டு", "ஒன்பது"];
    const romanised = ["poojyam", "onnu", "rendu", "moonu", "naalu", "anju", "aaru", "ezhu", "ettu", "onbadhu"];
    for (const [value, word] of tamil.entries()) expect(bundled.units.ta[word], word).toBe(value);
    for (const [value, word] of romanised.entries()) expect(bundled.units.ta[word], word).toBe(value);
  });

  it("R2.5 lists no Hindi or Tamil tens words and no hundred or thousand", () => {
    const all = [
      ...Object.keys(bundled.units.hi),
      ...Object.keys(bundled.units.ta),
      ...Object.keys(bundled.units.en),
      ...Object.keys(bundled.teens),
      ...Object.keys(bundled.tens),
      ...Object.keys(bundled.multipliers),
    ];
    for (const word of ["hundred", "thousand", "lakh", "crore", "௰", "௱", "௲", "bees", "tees", "पचास", "இருபது"]) {
      expect(all, word).not.toContain(word);
    }
  });
});
