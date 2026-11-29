import { describe, expect, it } from "vitest";
import { editWithin, endsWithPhrasePrefix, findPhraseSpans, foldWord, phraseOf, tokenize, wordMatches } from "./mask-match.ts";
describe("foldWord", () => {
  it("folds case, composition and Latin accents, and keeps Indic vowel signs", () => {
    expect(foldWord("Café")).toBe("cafe");
    expect(foldWord("cafe\u0301")).toBe("cafe");
    expect(foldWord("नीलम")).toBe("नीलम");
    expect(foldWord("கொடு".normalize("NFD"))).toBe("கொடு");
  });
});
describe("editWithin", () => {
  it("counts an insert, a delete, a replace and a swap of neighbours as one edit", () => {
    expect(editWithin("pineapple", "pineaple", 1)).toBe(true);
    expect(editWithin("pineapple", "pineapples", 1)).toBe(true);
    expect(editWithin("pineapple", "pineapble", 1)).toBe(true);
    expect(editWithin("pineapple", "pinaepple", 1)).toBe(true);
    expect(editWithin("pineapple", "pinapple2x", 1)).toBe(false);
    expect(editWithin("neelam", "neelam", 1)).toBe(true);
  });
});
describe("wordMatches", () => {
  it("allows one edit from 5 letters up, and none below", () => {
    expect(wordMatches("neelam", "neelaam")).toBe(true);
    expect(wordMatches("blue", "blua")).toBe(false);
    expect(wordMatches("blue", "BLUE")).toBe(true);
  });
  it("matches across scripts by key", () => {
    expect(wordMatches("neelam", "नीलम")).toBe(true);
    expect(wordMatches("नीलम", "neelam")).toBe(true);
  });
});
describe("tokenize", () => {
  it("returns words with their offsets and skips the [WORD] token", () => {
    const text = "hi [WORD] नीलम, ok";
    expect(tokenize(text).map((t) => t.text)).toEqual(["hi", "नीलम", "ok"]);
    const t = tokenize(text)[1];
    expect(text.slice(t?.start, t?.end)).toBe("नीलम");
  });
});
describe("phraseOf", () => {
  it("returns the words of a plain spelling and null when it has punctuation inside", () => {
    expect(phraseOf("  Blue   Mango ")).toEqual([["blue", "mango"], ["bluemango"]]);
    expect(phraseOf("neelam")).toEqual([["neelam"]]);
    expect(phraseOf("a-b")).toBeNull();
    expect(phraseOf("c++")).toBeNull();
    expect(phraseOf("   ")).toBeNull();
  });
});
describe("findPhraseSpans", () => {
  const phrases = phraseOf("blue mango") ?? [];
  it("finds a phrase across a short separator and the joined form", () => {
    const text = "say blue, mango now or bluemango";
    expect(findPhraseSpans(text, phrases).map((s) => text.slice(s.start, s.end))).toEqual(["blue, mango", "bluemango"]);
  });
  it("does not join words that are far apart", () => {
    expect(findPhraseSpans("blue and mango", phrases)).toEqual([]);
  });
});
describe("endsWithPhrasePrefix", () => {
  const phrases = phraseOf("blue mango") ?? [];
  it("is true when the text ends with a proper prefix of a multi-word spelling", () => {
    expect(endsWithPhrasePrefix("it is blue", phrases)).toBe(true);
    expect(endsWithPhrasePrefix("it is BLUE.", phrases)).toBe(true);
  });
  it("is false for the whole phrase, for another ending and for a single word spelling", () => {
    expect(endsWithPhrasePrefix("it is blue mango", phrases)).toBe(false);
    expect(endsWithPhrasePrefix("blue sky", phrases)).toBe(false);
    expect(endsWithPhrasePrefix("it is blue", phraseOf("blue") ?? [])).toBe(false);
    expect(endsWithPhrasePrefix("it is blue [WORD]", phrases)).toBe(false);
  });
});
