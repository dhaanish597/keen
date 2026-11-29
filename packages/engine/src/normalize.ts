// Tokenizer and token normaliser. Phrases and utterances go through the same code, so
// spelling variants ("paisaa"/"paisa", "jaldee"/"jaldi", "पाँच"/"पांच") give equal tokens.
// Offsets always point into the original text so evidence can be quoted verbatim.
import type { VariantRuleValue, Variants } from "./config/lexicon-schema.ts";

export interface Token {
  readonly start: number;
  readonly end: number;
  readonly norm: string;
}

const WORD_CHAR = "[\\p{L}\\p{M}\\p{N}\\u200C\\u200D]";
const TOKEN_PATTERN = new RegExp(`${WORD_CHAR}+(?:['\u2019]${WORD_CHAR}+)*`, "gu");
const STRIPPED = /['\u2019\u200C\u200D]/gu;
const DEVANAGARI = /\p{Script=Devanagari}/u;
const TAMIL = /\p{Script=Tamil}/u;
const REPEATED_LETTER = /(\p{L})\1+/gu;

function rulesFor(token: string, variants: Variants): readonly VariantRuleValue[] {
  if (DEVANAGARI.test(token)) return variants.devanagari;
  if (TAMIL.test(token)) return variants.tamil;
  return variants.latin;
}

function applyRule(token: string, rule: VariantRuleValue): string {
  if ("collapseRepeats" in rule) return token.replace(REPEATED_LETTER, "$1");
  return token.replaceAll(rule.from, rule.to);
}

export function normalizeToken(raw: string, variants: Variants): string {
  const base = raw.normalize("NFC").toLowerCase().replace(STRIPPED, "");
  return rulesFor(base, variants).reduce(applyRule, base);
}

export function tokenize(text: string, variants: Variants): readonly Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const norm = normalizeToken(match[0], variants);
    if (norm === "") continue;
    tokens.push({ start: match.index, end: match.index + match[0].length, norm });
  }
  return tokens;
}
