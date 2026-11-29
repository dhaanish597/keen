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
  // Locality (R6.3, bugfix-secret-word-mask): whatever counts as a match, the text outside the matches is kept in order.
  test.prop([wordArb.chain((word) => fc.tuple(fc.constant(word), finalArb(word)))], { numRuns: 400 })(
    "masking only replaces stretches of text: everything between the [WORD] tokens is kept, in order",
    ([word, text]) => {
      const masked = maskSecretWord(text, word);
      if (masked === text) return;
      const original = text.normalize("NFC");
      const parts = masked.split(MASK_TOKEN);
      expect(original.startsWith(parts[0] ?? "")).toBe(true);
      expect(original.endsWith(parts.at(-1) ?? "")).toBe(true);
      let from = 0;
      for (const part of parts) {
        const at = original.indexOf(part, from);
        expect(at).toBeGreaterThanOrEqual(from);
        from = at + part.length;
      }
    },
  );
  // Within one script, text more than one edit away from the word, or a word under 5 letters that is not it, is unchanged.
  // Cross-script text is outside this property on purpose: a Latin and a Devanagari word with the same consonant skeleton are
  // masked together (bugfix.md Expected 3).
  const alphabetOf = (word: string): string => (/[\u0900-\u097F]/u.test(word) ? DEVANAGARI : /[\u0B80-\u0BFF]/u.test(word) ? TAMIL : LATIN);
  const fold = (token: string): string => (/[\u0900-\u0BFF]/u.test(token) ? token.normalize("NFC").toLowerCase() : token.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
  /** Optimal string alignment distance, written as a full table, apart from the implementation under test. */
  function distance(a: string, b: string): number {
    const x = [...a];
    const y = [...b];
    const d: number[][] = Array.from({ length: x.length + 1 }, (_, i) => Array.from({ length: y.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
    for (let i = 1; i <= x.length; i += 1) {
      for (let j = 1; j <= y.length; j += 1) {
        const cost = x[i - 1] === y[j - 1] ? 0 : 1;
        d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
        if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
      }
    }
    return d[x.length]![y.length]!;
  }
  const isNear = (token: string, word: string): boolean => {
    const wanted = fold(word);
    const allowed = [...wanted].filter((c) => /\p{L}/u.test(c)).length >= 5 ? 1 : 0;
    return distance(fold(token), wanted) <= allowed;
  };
  const plain = (word: string): boolean => !/[^\p{L}\p{M}\p{N}]/u.test(word);
  test.prop(
    [
      wordArb.filter(plain).chain((word) =>
        fc.tuple(
          fc.constant(word),
          fc.array(fc.tuple(piece(alphabetOf(word)), fc.constantFrom(...SEPARATORS)).map(([p, sep]) => p + sep), { minLength: 1, maxLength: 6 }).map((parts) => parts.join("")),
        ),
      ),
    ],
    { numRuns: 500 },
  )("text with no word within one edit of the secret (in its own script) is unchanged", ([word, text]) => {
    const tokens = text.split(/[^\p{L}\p{M}\p{N}]+/u).filter((t) => t !== "");
    if (tokens.some((token) => isNear(token, word))) return;
    expect(maskSecretWord(text, word)).toBe(text);
  });
  // P36 · H1: one wrong letter in a word of 5 letters or more never lets the word through.
  const oneEdit = fc.record({ kind: fc.constantFrom("replace", "insert", "delete", "swap"), at: fc.nat({ max: 20 }), letter: fc.constantFrom(...LATIN.slice(0, 26)) });
  const edited = (word: string, e: { kind: string; at: number; letter: string }): string => {
    const chars = [...word];
    const i = e.at % chars.length;
    if (e.kind === "replace") chars[i] = e.letter;
    else if (e.kind === "insert") chars.splice(i, 0, e.letter);
    else if (e.kind === "delete") chars.splice(i, 1);
    else if (i + 1 < chars.length) [chars[i], chars[i + 1]] = [chars[i + 1] as string, chars[i] as string];
    return chars.join("");
  };
  test.prop([piece(LATIN.slice(0, 26), 12).filter((w) => w.length >= 5), oneEdit, fc.constantFrom("hello ", "the word is ", "")], { numRuns: 500 })(
    "P36 H1 · a word with one edit is masked too (5 letters or more)",
    (word, e, before) => {
      const heard = edited(word, e);
      const masked = maskSecretWord(`${before}${heard} ok`, word);
      expect(masked.split(/[^\p{L}\p{M}\p{N}]+/u)).not.toContain(heard);
    },
  );
});
