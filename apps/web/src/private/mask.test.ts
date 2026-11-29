import { describe, expect, it } from "vitest";
import { redact } from "@keen/engine";
import { MASK_TOKEN, maskSecretWord } from "./mask.ts";

describe("maskSecretWord examples (the-keen 6.3)", () => {
  it("masks a Hindi word inside a Hinglish line", () => {
    expect(maskSecretWord("mera favourite सेब hai na", "सेब")).toBe("mera favourite [WORD] hai na");
  });
  it("ignores case, in both directions", () => {
    expect(maskSecretWord("Blue BLUE blue bLuE", "BlUe")).toBe("[WORD] [WORD] [WORD] [WORD]");
  });
  it("masks next to punctuation", () => {
    expect(maskSecretWord("It is blue. (blue), blue! 'blue' blue?", "blue")).toBe(
      "It is [WORD]. ([WORD]), [WORD]! '[WORD]' [WORD]?",
    );
  });
  it("leaves a word that sits inside a longer word", () => {
    for (const text of ["blueberry", "ablue", "blue2", "2blue", "bluebell blue2x"]) {
      expect(maskSecretWord(text, "blue")).toBe(text);
    }
  });
  it("treats an underscore or a hyphen as a boundary", () => {
    expect(maskSecretWord("blue_sky and blue-sky", "blue")).toBe("[WORD]_sky and [WORD]-sky");
  });
  it("masks every occurrence", () => {
    expect(maskSecretWord("blue blue", "blue")).toBe("[WORD] [WORD]");
  });
  it("does nothing without a word, or with a blank one", () => {
    expect(maskSecretWord("hello blue", null)).toBe("hello blue");
    expect(maskSecretWord("hello blue", "")).toBe("hello blue");
    expect(maskSecretWord("hello blue", "   ")).toBe("hello blue");
  });
  it("trims the word and matches a phrase across any spacing", () => {
    expect(maskSecretWord("the blue  elephant sat", "  blue elephant ")).toBe("the [WORD] sat");
  });
  it("matches regular expression characters literally", () => {
    expect(maskSecretWord("axb a.b c++ cxx", "a.b")).toBe("axb [WORD] c++ cxx");
    expect(maskSecretWord("axb a.b c++ cxx", "c++")).toBe("axb a.b [WORD] cxx");
    expect(maskSecretWord("say (hi) now", "(hi)")).toBe("say [WORD] now");
  });
  it("masks a word that contains a hyphen (regression: P36 counterexample [\"a-\", [\"a \"]])", () => {
    expect(maskSecretWord("say a- now", "a-")).toBe("say [WORD] now");
    expect(maskSecretWord("ल-हडक9 कहो", "ल-हडक9")).toBe("[WORD] कहो");
  });
  it("treats vowel signs and virama as part of a Tamil word", () => {
    expect(maskSecretWord("தமிழ் நாடு", "தமிழ்")).toBe("[WORD] நாடு");
    expect(maskSecretWord("தமிழ்நாடு", "தமிழ்")).toBe("தமிழ்நாடு");
    expect(maskSecretWord("தமிழ்", "தமிழ")).toBe("தமிழ்");
  });
  it("treats matras as part of a Devanagari word", () => {
    expect(maskSecretWord("किताब किताबें", "किताब")).toBe("[WORD] किताबें");
  });
  it("matches a decomposed word against composed text, and the reverse", () => {
    const composed = "கொடு";
    const decomposed = composed.normalize("NFD");
    expect(decomposed).not.toBe(composed);
    expect(maskSecretWord(`அது ${composed} ஆம்`, decomposed)).toBe("அது [WORD] ஆம்");
    expect(maskSecretWord(`அது ${decomposed} ஆம்`, composed)).toBe("அது [WORD] ஆம்");
  });
  it("returns the text unchanged, byte for byte, when there is no match", () => {
    const text = "e\u0301cole blue2";
    expect(maskSecretWord(text, "blue")).toBe(text);
  });
  it("leaves the constant token for a secret word that is the token's own letters", () => {
    expect(maskSecretWord("say word now", "word")).toBe("say [WORD] now");
  });
  it("uses a token that redaction leaves alone", () => {
    expect(MASK_TOKEN).toBe("[WORD]");
    expect(redact("call [WORD] now")).toBe("call [WORD] now");
  });
  it("is idempotent for a word that cannot match its own token", () => {
    const once = maskSecretWord("it is blue", "blue");
    expect(maskSecretWord(once, "blue")).toBe(once);
  });
});
