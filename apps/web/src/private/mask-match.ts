// Matching of the secret word's spellings against heard text, word by word (bugfix-secret-word-mask, Expected 2 to 4).
// Pure functions on strings: no storage, no clock.
import { crossScriptMatch, scriptOf } from "./phonetic.ts";

/** The constant that replaces the secret word. Redaction leaves it alone. */
export const MASK_TOKEN = "[WORD]";
export const WORD_CHAR = "\\p{L}\\p{M}\\p{N}";
/** Words of this many letters or more may be heard with one wrong letter. */
export const TOLERANCE_FROM_LETTERS = 5;
/** Characters allowed between two words of a multi-word spelling. */
const MAX_GAP = 3;
const WORD_RUN = new RegExp(`[${WORD_CHAR}]+`, "gu");
const NOT_WORD = new RegExp(`^[^${WORD_CHAR}]{1,${MAX_GAP}}$`, "u");
const HAS_WORD = new RegExp(`[${WORD_CHAR}]`, "u");

export type Span = Readonly<{ start: number; end: number }>;
export type Token = Readonly<{ text: string; start: number; end: number }>;
/** One way of saying the secret: its words, folded. A phrase of one word is a plain word. */
export type Phrase = readonly string[];

/** NFC and lower case; for Latin letters also without accents. Devanagari and Tamil vowel signs are kept. */
export function foldWord(word: string): string {
  const lower = word.normalize("NFC").toLowerCase();
  if (scriptOf(lower) !== "latin") return lower;
  return lower.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
}

/** True when `a` and `b` are `max` edits apart or fewer: insert, delete, replace, or swap two neighbours. */
export function editWithin(a: string, b: string, max: number): boolean {
  const x = [...a];
  const y = [...b];
  if (Math.abs(x.length - y.length) > max) return false;
  let before: number[] = Array.from({ length: y.length + 1 }, (_, j) => j);
  let older: number[] = [];
  for (let i = 1; i <= x.length; i += 1) {
    const row: number[] = [i];
    for (let j = 1; j <= y.length; j += 1) {
      let best = Math.min((before[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (before[j - 1] ?? 0) + (x[i - 1] === y[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) best = Math.min(best, (older[j - 2] ?? 0) + 1);
      row.push(best);
    }
    older = before;
    before = row;
  }
  return (before[y.length] ?? Infinity) <= max;
}

const lettersIn = (word: string): number => [...word].filter((c) => /\p{L}/u.test(c)).length;

/** Does the heard word stand for the spelling's word (already folded)? Same word, one edit, or the same word in another script. */
export function wordMatches(spellingWord: string, heard: string): boolean {
  const folded = foldWord(heard);
  if (folded === spellingWord) return true;
  const sameScript = scriptOf(folded) === scriptOf(spellingWord);
  if (sameScript && lettersIn(spellingWord) >= TOLERANCE_FROM_LETTERS && editWithin(spellingWord, folded, 1)) return true;
  return !sameScript && crossScriptMatch(spellingWord, folded);
}

/** Where the `[WORD]` token already stands in the text. */
export function maskRanges(text: string): readonly Span[] {
  const ranges: Span[] = [];
  for (let at = text.indexOf(MASK_TOKEN); at !== -1; at = text.indexOf(MASK_TOKEN, at + MASK_TOKEN.length)) {
    ranges.push({ start: at, end: at + MASK_TOKEN.length });
  }
  return ranges;
}
/** The words of the text with their offsets. The `[WORD]` token is skipped, so a mask is never matched again. */
export function tokenize(text: string): readonly Token[] {
  const masked = maskRanges(text);
  return [...text.matchAll(WORD_RUN)]
    .map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }))
    .filter((t) => !masked.some((s) => t.start >= s.start && t.end <= s.end));
}

/**
 * The phrases for one stored spelling, or null when it cannot be matched word by word (it is blank, or it has punctuation inside
 * a word such as `a-` or `c++`, which only the exact match handles). A multi-word spelling also gets its joined form.
 */
export function phraseOf(spelling: string): readonly Phrase[] | null {
  const trimmed = spelling.normalize("NFC").trim();
  if (trimmed === "" || new RegExp(`[^${WORD_CHAR}\\s]`, "u").test(trimmed)) return null;
  const words = trimmed.split(/\s+/u).map(foldWord);
  return words.length === 1 ? [words] : [words, [words.join("")]];
}

function followsAt(text: string, tokens: readonly Token[], at: number, phrase: Phrase): boolean {
  return phrase.every((word, k) => {
    const token = tokens[at + k];
    if (token === undefined || !wordMatches(word, token.text)) return false;
    const previous = tokens[at + k - 1];
    return k === 0 || previous === undefined || NOT_WORD.test(text.slice(previous.end, token.start));
  });
}

/** Where the phrases occur in the text, as whole words, longest match at each place. */
export function findPhraseSpans(text: string, phrases: readonly Phrase[]): readonly Span[] {
  const tokens = tokenize(text);
  const spans: Span[] = [];
  tokens.forEach((first, at) => {
    const lengths = phrases.filter((phrase) => followsAt(text, tokens, at, phrase)).map((phrase) => phrase.length);
    const last = tokens[at + Math.max(0, ...lengths) - 1];
    if (lengths.length > 0 && last !== undefined) spans.push({ start: first.start, end: last.end });
  });
  return spans;
}

/** Does the text end with the first words of a longer phrase, so the next final may complete it? */
export function endsWithPhrasePrefix(text: string, phrases: readonly Phrase[]): boolean {
  const tokens = tokenize(text);
  const last = tokens.at(-1);
  if (last === undefined || HAS_WORD.test(text.slice(last.end))) return false;
  return phrases.some((phrase) =>
    Array.from({ length: Math.min(phrase.length - 1, tokens.length) }, (_, i) => i + 1).some((k) =>
      followsAt(text, tokens, tokens.length - k, phrase.slice(0, k)),
    ),
  );
}
