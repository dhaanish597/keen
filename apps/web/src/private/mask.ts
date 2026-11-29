// Replaces the family's secret word with a constant token before any other processing, so the
// word cannot reach the model, a séance or a log (the-keen 6.3, P36, bugfix-secret-word-mask).
//
// Every stored spelling is masked, in two passes over the same text:
//  1. an exact pass: whole word, any case, NFC, with the spelling's own punctuation taken literally;
//  2. a word-by-word pass: accents folded for Latin, one wrong letter from 5 letters up, the same word in another script
//     (phonetic.ts), and a multi-word spelling heard as one run, a joined word, or across finals (`maskWindow`).
import { MASK_TOKEN, WORD_CHAR, endsWithPhrasePrefix, findPhraseSpans, maskRanges, phraseOf, type Phrase, type Span } from "./mask-match.ts";

export { MASK_TOKEN };
const JOIN = "\n";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}
/** Words of the spelling match whole words only, with any spacing between them. */
function patternFor(spelling: string): RegExp | null {
  const parts = spelling.split(/\s+/u).filter((part) => part !== "");
  if (parts.length === 0) return null;
  const body = parts.map(escapeRegExp).join("\\s+");
  return new RegExp(`(?<![${WORD_CHAR}])${body}(?![${WORD_CHAR}])`, "giu");
}
const clean = (spellings: readonly string[]): readonly string[] =>
  [...new Set(spellings.map((s) => s.normalize("NFC").trim()).filter((s) => s !== ""))];
const phrasesOf = (spellings: readonly string[]): readonly Phrase[] => clean(spellings).flatMap((s) => phraseOf(s) ?? []);

function exactSpans(text: string, spellings: readonly string[]): readonly Span[] {
  const masked = maskRanges(text);
  return clean(spellings)
    .flatMap((spelling) => {
      const pattern = patternFor(spelling);
      return pattern === null ? [] : [...text.matchAll(pattern)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
    })
    .filter((span) => !masked.some((range) => span.start >= range.start && span.end <= range.end));
}
function mergeSpans(spans: readonly Span[]): readonly Span[] {
  const merged: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const last = merged.at(-1);
    if (last !== undefined && span.start <= last.end) merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, span.end) };
    else merged.push(span);
  }
  return merged;
}

type Slot = Readonly<{ start: number; end: number }>;
const overlaps = (slot: Slot, span: Span): boolean => slot.start < span.end && slot.end > span.start;

/** Rewrites one item: the parts of spans that fall in it are removed, and the token goes in the first item that may still change. */
function rewriteItem(joined: string, slots: readonly Slot[], spans: readonly Span[], index: number, from: number): string {
  const slot = slots[index] as Slot;
  let out = "";
  let at = slot.start;
  let trimStart = false;
  for (const span of spans.filter((s) => overlaps(slot, s))) {
    const first = slots.findIndex((other, i) => i >= from && overlaps(other, span));
    const a = Math.max(span.start, slot.start);
    out += joined.slice(at, a);
    if (first === index) out += MASK_TOKEN;
    else if (a === slot.start) trimStart = true;
    at = Math.min(span.end, slot.end);
  }
  out += joined.slice(at, slot.end);
  return trimStart ? out.trimStart() : out;
}

/**
 * Masks a run of finals together, so a secret that was split across two finals is found. Finals before `from` are context that is
 * already released: they are returned as they are, and a match that began in them puts its token in the first final from `from`.
 * A final with no match comes back exactly as it was given.
 */
export function maskWindow(texts: readonly string[], spellings: readonly string[], from = 0): readonly string[] {
  if (clean(spellings).length === 0) return texts;
  const items = texts.map((text) => text.normalize("NFC"));
  const joined = items.join(JOIN);
  const slots: Slot[] = [];
  let offset = 0;
  for (const item of items) {
    slots.push({ start: offset, end: offset + item.length });
    offset += item.length + JOIN.length;
  }
  const spans = mergeSpans([...exactSpans(joined, spellings), ...findPhraseSpans(joined, phrasesOf(spellings))]);
  return texts.map((text, index) => {
    const touched = index >= from && spans.some((span) => overlaps(slots[index] as Slot, span));
    return touched ? rewriteItem(joined, slots, spans, index, from) : text;
  });
}

/**
 * Replaces every whole-word occurrence of the secret with `[WORD]`. `secret` is one spelling or all of them. The text is
 * returned exactly as given when nothing matches.
 */
export function maskSecretWord(text: string, secret: string | readonly string[] | null): string {
  if (secret === null) return text;
  return maskWindow([text], typeof secret === "string" ? [secret] : secret, 0)[0] ?? text;
}

/** Does the text end with the first words of a multi-word spelling? The hold-back waits for the next final then. */
export function endsWithSecretPrefix(text: string, spellings: readonly string[]): boolean {
  return endsWithPhrasePrefix(text, phrasesOf(spellings));
}
