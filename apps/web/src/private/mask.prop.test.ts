// P36 (mask part) · R6.2, R6.3: the secret word never survives masking.
import fc from "fast-check";
import { describe, expect } from "vitest";
import { test } from "@fast-check/vitest";
import { MASK_TOKEN, maskSecretWord } from "./mask.ts";

const LATIN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZéÉñ";
const DEVANAGARI = "अआइईउऊएऐओऔकखगघचछजझटठडढणतथदधनपफबभमयरलवशषसह\u093E\u093F\u0940\u0941\u0942\u0947\u0948\u094B\u094C\u094D\u0902\u0901";
const TAMIL = "அஆஇஈஉஊஎஏஐஒஓகஙசஞடணதநபமயரலவழளறன\u0BBE\u0BBF\u0BC0\u0BC1\u0BC2\u0BC6\u0BC7\u0BC8\u0BCA\u0BCB\u0BCC\u0BCD";
const DIGITS = "0123456789";
const INNER_PUNCTUATION = "-'.+_/()";
const SEPARATORS = [" ", "  ", ", ", ". ", "! ", "? ", "-", "_", "… ", " (", ") ", "\n"];

const letters = (alphabet: string) => fc.constantFrom(...alphabet);
const piece = (alphabet: string, max = 8) => fc.array(letters(alphabet), { minLength: 1, maxLength: max }).map((a) => a.join(""));

/** A secret word in one script, possibly with digits and inner punctuation (never blank, never edge-spaced). */
const wordArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom(LATIN, DEVANAGARI, TAMIL),
    fc.array(fc.constantFrom(...(DIGITS + INNER_PUNCTUATION)), { maxLength: 2 }),
    fc.integer({ min: 1, max: 3 }),
  )
  .chain(([alphabet, extra, count]) =>
    fc.array(piece(alphabet, 5), { minLength: count, maxLength: count }).map((parts) => parts.join(extra[0] ?? "") + extra.slice(1).join("")),
  )
  .filter((word) => word.trim().length > 0 && word.trim() === word && word.length <= 32);

const recase = (word: string, how: "same" | "upper" | "lower" | "mixed"): string => {
  if (how === "upper") return word.toUpperCase();
  if (how === "lower") return word.toLowerCase();
  if (how === "mixed") return [...word].map((c, i) => (i % 2 ? c.toLowerCase() : c.toUpperCase())).join("");
  return word;
};

const finalArb = (word: string): fc.Arbitrary<string> =>
  fc
    .array(
      fc.oneof(
        fc.tuple(fc.constantFrom(...(["same", "upper", "lower", "mixed"] as const)), fc.constantFrom(...SEPARATORS)).map(([how, sep]) => recase(word, how) + sep),
        fc.tuple(piece(LATIN), fc.constantFrom(...SEPARATORS)).map(([p, sep]) => p + sep),
        fc.tuple(piece(DEVANAGARI), fc.constantFrom(...SEPARATORS)).map(([p, sep]) => p + sep),
        fc.tuple(piece(TAMIL), fc.constantFrom(...SEPARATORS)).map(([p, sep]) => p + sep),
      ),
      { minLength: 1, maxLength: 8 },
    )
    .map((parts) => parts.join(""));

const isWordChar = (ch: string | undefined): boolean => ch !== undefined && /[\p{L}\p{M}\p{N}]/u.test(ch);

/** An independent definition of "a whole-word occurrence", written by scanning rather than by regular expression. */
function wholeWordOccurrences(text: string, word: string): number {
  const want = word.normalize("NFC").toLowerCase();
  const chars = [...text.normalize("NFC")];
  let found = 0;
  for (let start = 0; start < chars.length; start += 1) {
    const length = [...want].length;
    const candidate = chars.slice(start, start + length).join("");
    if (candidate.toLowerCase() !== want) continue;
    if (!isWordChar(chars[start - 1]) && !isWordChar(chars[start + length])) found += 1;
  }
  return found;
}
const withoutTokens = (text: string): string => text.split(MASK_TOKEN).join(" ");

describe("P36 · R6.2, R6.3 the mask removes every whole-word occurrence", () => {
  test.prop([wordArb.chain((word) => fc.tuple(fc.constant(word), fc.array(finalArb(word), { minLength: 1, maxLength: 5 })))], {
    numRuns: 600,
  })("no finals keep a whole-word occurrence of the secret word", ([word, finals]) => {
    for (const text of finals) {
      const masked = maskSecretWord(text, word);
      // `[WORD]` is a constant token and says nothing about the word (a word such as "word" is
      // spelled by its own token), so tokens are removed before looking for the secret word.
      expect(wholeWordOccurrences(withoutTokens(masked), word)).toBe(0);
    }
  });
  test.prop([wordArb.chain((word) => fc.tuple(fc.constant(word), finalArb(word)))], { numRuns: 400 })(
    "masking never touches text outside the matches: unmatched text is unchanged",
    ([word, text]) => {
      if (wholeWordOccurrences(text, word) === 0) expect(maskSecretWord(text, word)).toBe(text);
    },
  );
});
