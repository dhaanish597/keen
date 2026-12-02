import { describe, expect, it } from "vitest";
import { sharesFirstWord, startsNewUtterance, type PendingInterim } from "./pending-interim.ts";

const pending = (text: string, index = 0): PendingInterim => ({ text, index, confidence: 0 });

describe("sharesFirstWord", () => {
  it("is true for the same first word, ignoring case and punctuation", () => {
    expect(sharesFirstWord("That is not", "that, is not possible")).toBe(true);
  });
  it("is true while the first word is still being spelled out, from two letters", () => {
    expect(sharesFirstWord("hel", "hello there")).toBe(true);
    expect(sharesFirstWord("h", "hello")).toBe(false);
  });
  it("is false for another first word, and for text with no words", () => {
    expect(sharesFirstWord("that is", "do you")).toBe(false);
    expect(sharesFirstWord("...", "do you")).toBe(false);
  });
  it("works for Devanagari and Tamil", () => {
    expect(sharesFirstWord("आप गिरफ्तार हैं", "आप गिरफ्तार")).toBe(true);
    expect(sharesFirstWord("நீங்கள் இப்போது", "பணம் அனுப்புங்கள்")).toBe(false);
  });
});

describe("startsNewUtterance", () => {
  it("never for a continuation", () => {
    expect(startsNewUtterance(pending("that is"), "that is not", { index: 0, size: 1 })).toBe(false);
  });
  it("yes for another first word in a one-result list, or at another index", () => {
    expect(startsNewUtterance(pending("that is"), "do", { index: 0, size: 1 })).toBe(true);
    expect(startsNewUtterance(pending("that is", 1), "do", { index: 3, size: 4 })).toBe(true);
    expect(startsNewUtterance(pending("that is", 2), "do", { index: 0, size: 1 })).toBe(true);
  });
  it("no for another first word at the same index of a longer list: the recogniser revised itself", () => {
    expect(startsNewUtterance(pending("recipe for", 2), "receipt for", { index: 2, size: 3 })).toBe(false);
  });
});
