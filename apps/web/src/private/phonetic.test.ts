import { describe, expect, it } from "vitest";
import { crossScriptMatch, phoneticKey, scriptOf } from "./phonetic.ts";
describe("scriptOf", () => {
  it("names the script of a word", () => {
    expect(scriptOf("neelam")).toBe("latin");
    expect(scriptOf("नीलम")).toBe("devanagari");
    expect(scriptOf("நீலம்")).toBe("tamil");
    expect(scriptOf("123")).toBe("other");
  });
});
describe("phoneticKey: a consonant skeleton that is the same in every script", () => {
  it("gives neelam, नीलम and நீலம் the same key", () => {
    const key = phoneticKey("neelam");
    expect(key).not.toBe("");
    expect(phoneticKey("नीलम")).toBe(key);
    expect(phoneticKey("நீலம்")).toBe(key);
  });
  it("ignores vowel length and case, and a doubled consonant", () => {
    expect(phoneticKey("Nilam")).toBe(phoneticKey("neelam"));
    expect(phoneticKey("pappu")).toBe(phoneticKey("पप्पु"));
  });
  it("matches common names written in each script", () => {
    const pairs: ReadonlyArray<readonly [string, string, string]> = [
      ["kamal", "कमल", "கமல்"],
      ["priya", "प्रिया", "பிரியா"],
      ["ravi", "रवि", "ரவி"],
      ["sundar", "सुंदर", "சுந்தர்"],
      ["lakshmi", "लक्ष्मी", "லக்ஷ்மி"],
      ["mango", "मैंगो", "மாங்கோ"],
    ];
    for (const [latin, hindi, tamil] of pairs) {
      expect(phoneticKey(hindi), latin).toBe(phoneticKey(latin));
      expect(phoneticKey(tamil), latin).toBe(phoneticKey(latin));
    }
  });
  it("gives an empty key when a word has no consonant", () => {
    expect(phoneticKey("aai")).toBe("");
    expect(phoneticKey("")).toBe("");
  });
});
describe("crossScriptMatch", () => {
  it("matches across scripts only", () => {
    expect(crossScriptMatch("neelam", "नीलम")).toBe(true);
    expect(crossScriptMatch("नीलम", "நீலம்")).toBe(true);
    expect(crossScriptMatch("neelam", "nilam")).toBe(false);
  });
  it("needs a key of two consonants at least", () => {
    expect(crossScriptMatch("ma", "म")).toBe(false);
  });
  it("does not match a different word", () => {
    expect(crossScriptMatch("neelam", "सेब")).toBe(false);
    expect(crossScriptMatch("neelam", "கமல்")).toBe(false);
  });
});
