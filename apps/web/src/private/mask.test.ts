import { describe, expect, it } from "vitest";
import { redact } from "@keen/engine";
import { MASK_TOKEN, endsWithSecretPrefix, maskSecretWord, maskWindow } from "./mask.ts";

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

describe("maskSecretWord: H1 (bugfix-secret-word-mask)", () => {
  it("masks a Devanagari or Tamil spelling of a word typed in Latin letters", () => {
    expect(maskSecretWord("mera shabd नीलम है", "neelam")).toBe("mera shabd [WORD] है");
    expect(maskSecretWord("என் சொல் நீலம் ஆகும்", "neelam")).toBe("என் சொல் [WORD] ஆகும்");
  });
  it("masks every stored spelling, whichever script is heard", () => {
    const spellings = ["blue", "नीला", "நீலம்"];
    expect(maskSecretWord("the word is नीला ok", spellings)).toBe("the word is [WORD] ok");
    expect(maskSecretWord("the word is நீலம் ok", spellings)).toBe("the word is [WORD] ok");
    expect(maskSecretWord("the word is BLUE ok", spellings)).toBe("the word is [WORD] ok");
  });
  it("masks a word with one wrong letter, from 5 letters up, and nothing shorter", () => {
    expect(maskSecretWord("it is neelaam today", "neelam")).toBe("it is [WORD] today");
    expect(maskSecretWord("it is pinapple today", "pineapple")).toBe("it is [WORD] today");
    expect(maskSecretWord("it is blu today", "blue")).toBe("it is blu today");
    expect(maskSecretWord("it is blua today", "blue")).toBe("it is blua today");
  });
  it("ignores accents on Latin letters but keeps Indic vowel signs", () => {
    expect(maskSecretWord("un café noir", "cafe")).toBe("un [WORD] noir");
    expect(maskSecretWord("तमिल", "तमिळ")).toBe("तमिल");
  });
  it("keeps the exact, punctuation-literal match for spellings with punctuation", () => {
    expect(maskSecretWord("a b c++ d", "c++")).toBe("a b [WORD] d");
    expect(maskSecretWord("a b c d", "c++")).toBe("a b c d");
  });
  it("masks a two-word secret across a comma, and in joined form", () => {
    expect(maskSecretWord("say blue, mango now", "blue mango")).toBe("say [WORD] now");
    expect(maskSecretWord("say bluemango now", "blue mango")).toBe("say [WORD] now");
  });
  it("never matches inside the [WORD] token, so masking twice changes nothing", () => {
    const once = maskSecretWord("it is blue", ["blue", "words"]);
    expect(maskSecretWord(once, ["blue", "words", "wordz"])).toBe(once);
  });
});
describe("maskWindow: a secret split across finals", () => {
  it("masks a two-word secret split across two finals and releases both", () => {
    expect(maskWindow(["it is blue", "mango please"], ["blue mango"], 0)).toEqual(["it is [WORD]", "please"]);
  });
  it("puts the token in the first final that is still held when the first half is already out", () => {
    expect(maskWindow(["it is blue", "mango please"], ["blue mango"], 1)).toEqual(["it is blue", "[WORD] please"]);
  });
  it("leaves every other final as it was, byte for byte", () => {
    const texts = ["e\u0301cole", "blue mango"];
    expect(maskWindow(texts, ["blue mango"], 0)).toEqual(["e\u0301cole", "[WORD]"]);
  });
  it("changes nothing without spellings", () => {
    expect(maskWindow(["a", "b"], [], 0)).toEqual(["a", "b"]);
  });
});
describe("endsWithSecretPrefix", () => {
  it("is true only for a multi-word spelling whose first words end the text", () => {
    expect(endsWithSecretPrefix("it is blue", ["blue mango"])).toBe(true);
    expect(endsWithSecretPrefix("it is blue", ["blue"])).toBe(false);
    expect(endsWithSecretPrefix("it is blue", [])).toBe(false);
    expect(endsWithSecretPrefix("blue mango", ["blue mango"])).toBe(false);
  });
});
