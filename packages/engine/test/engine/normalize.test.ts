import { describe, expect, it } from "vitest";
import variantsJson from "../../lexicon/variants.json" with { type: "json" };
import { VariantsSchema } from "../../src/config/lexicon-schema.ts";
import { normalizeToken, tokenize } from "../../src/normalize.ts";

const variants = VariantsSchema.parse(variantsJson);

function norms(text: string): string[] {
  return tokenize(text, variants).map((t) => t.norm);
}

describe("tokenize offsets (R3.1)", () => {
  it("maps every token back to its original slice", () => {
    const text = "  Do NOT tell anyone, okay?  ";
    const tokens = tokenize(text, variants);
    expect(tokens.map((t) => text.slice(t.start, t.end))).toEqual(["Do", "NOT", "tell", "anyone", "okay"]);
    expect(tokens.map((t) => t.norm)).toEqual(["do", "not", "tel", "anyone", "okay"]);
  });

  it("keeps offsets in the original text, not the normalised one", () => {
    const text = "Don\u2019t paisaa";
    const tokens = tokenize(text, variants);
    expect(text.slice(tokens[0]!.start, tokens[0]!.end)).toBe("Don\u2019t");
    expect(text.slice(tokens[1]!.start, tokens[1]!.end)).toBe("paisaa");
  });

  it("splits Devanagari and Tamil words and keeps combining marks inside tokens", () => {
    const text = "आपका बेटा, அவர் வந்தார்";
    const tokens = tokenize(text, variants);
    expect(tokens.map((t) => text.slice(t.start, t.end))).toEqual(["आपका", "बेटा", "அவர்", "வந்தார்"]);
  });

  it("returns no tokens for empty or punctuation-only text", () => {
    expect(tokenize("", variants)).toEqual([]);
    expect(tokenize("... !? --", variants)).toEqual([]);
  });

  it("keeps digits as tokens", () => {
    expect(norms("within 2 hours")).toEqual(["within", "2", "hours"]);
  });

  it("drops a token that normalises to nothing", () => {
    expect(norms("a \u200D b")).toEqual(["a", "b"]);
  });

  it("returns tokens in increasing, non-overlapping order", () => {
    const tokens = tokenize("one two  three", variants);
    for (let i = 1; i < tokens.length; i += 1) {
      expect(tokens[i]!.start).toBeGreaterThanOrEqual(tokens[i - 1]!.end);
    }
  });
});

describe("token normalisation (R3.1, R3.2)", () => {
  it.each([
    ["paisaa", "paisa"],
    ["PAISAAAA", "paisa"],
    ["jaldee", "jaldi"],
    ["jaldii", "jaldi"],
    ["पाँच", "पांच"],
    ["ज\u093c", "ज"],
    ["\u095b", "ज"],
    ["क्\u200Dष", "क्ष"],
    ["can\u200Cnot", "cannot"],
    ["don't", "dont"],
    ["Don\u2019T", "dont"],
    ["e\u0301cole", "\u00e9cole"],
  ])("%s and %s give equal tokens", (a, b) => {
    expect(norms(a)).toEqual(norms(b));
    expect(norms(a)).toHaveLength(1);
  });

  it("tokenises the typed token [NUM] to num", () => {
    expect(norms("send [NUM] now")).toEqual(["send", "num", "now"]);
  });

  it("gives different tokens to different words", () => {
    expect(norms("paisa")).not.toEqual(norms("pasa"));
    expect(norms("pin")).not.toEqual(norms("spinning"));
  });

  it("is idempotent on its own output", () => {
    for (const word of ["paisaa", "jaldee", "पाँच", "Don't"]) {
      const once = normalizeToken(word, variants);
      expect(normalizeToken(once, variants)).toBe(once);
    }
  });

  it("applies rules in file order", () => {
    const ordered = VariantsSchema.parse({
      version: 1,
      latin: [{ from: "a", to: "b" }, { from: "b", to: "c" }],
      devanagari: [],
      tamil: [],
    });
    expect(normalizeToken("a", ordered)).toBe("c");
  });

  it("does not collapse repeated digits", () => {
    expect(norms("100")).toEqual(["100"]);
  });
});
