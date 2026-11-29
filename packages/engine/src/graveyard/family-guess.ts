// `guessFamily`: which of the eight script families a call looks like, from cue phrases built from
// the train split only (lexicon/families.json). Pure. The guess is shown to the user, who can edit
// it before burying the script, so a wrong guess costs a tap and not a wrong claim.
import { z } from "zod";
import { ENGINE_CONFIG } from "../config/load.ts";
import type { Variants } from "../config/lexicon-schema.ts";
import { tokenize } from "../normalize.ts";
import familiesRaw from "../../lexicon/families.json" with { type: "json" };
import { FAMILIES, type FamilyGuess } from "./families.ts";
const Phrases = z.array(z.string().min(1).max(120));
const ByLang = z.object({ en: Phrases, hi: Phrases, ta: Phrases }).strict();
export const FamilyLexiconSchema = z
  .object({
    version: z.int().min(1),
    minHits: z.int().min(1),
    // "hand" or the id of a train script, like the signal lexicons. `validate-corpus` checks it.
    sources: z.array(z.string().min(1)).min(1),
    review: z.partialRecord(z.enum(["hi", "ta"]), z.enum(["pending", "done"])).optional(),
    families: z.object(Object.fromEntries(FAMILIES.map((f) => [f, ByLang])) as Record<(typeof FAMILIES)[number], typeof ByLang>).strict(),
  })
  .strict();
export type FamilyLexicon = Readonly<z.infer<typeof FamilyLexiconSchema>>;
export const FAMILY_LEXICON: FamilyLexicon = FamilyLexiconSchema.parse(familiesRaw);
type Tokens = readonly string[];
function normTokens(text: string, variants: Variants): Tokens {
  return tokenize(text, variants).map((token) => token.norm);
}
function occursIn(haystack: Tokens, needle: Tokens): boolean {
  if (needle.length === 0) return false;
  for (let at = 0; at + needle.length <= haystack.length; at += 1) {
    if (needle.every((norm, offset) => haystack[at + offset] === norm)) return true;
  }
  return false;
}
function hitsFor(family: (typeof FAMILIES)[number], lex: FamilyLexicon, texts: readonly Tokens[], variants: Variants): number {
  const phrases = Object.values(lex.families[family]).flat();
  const distinct = new Set(phrases.map((phrase) => normTokens(phrase, variants).join(" ")));
  let hits = 0;
  for (const key of distinct) {
    const needle = key === "" ? [] : key.split(" ");
    if (texts.some((text) => occursIn(text, needle))) hits += 1;
  }
  return hits;
}
/** The family with the most distinct phrase hits, when it has at least `minHits` and beats the runner-up. */
export function guessFamily(
  texts: readonly string[],
  lex: FamilyLexicon = FAMILY_LEXICON,
  variants: Variants = ENGINE_CONFIG.variants,
): FamilyGuess {
  const tokens = texts.map((text) => normTokens(text, variants));
  const ranked = FAMILIES.map((family) => ({ family, hits: hitsFor(family, lex, tokens, variants) })).toSorted(
    (a, b) => b.hits - a.hits,
  );
  const [top, second] = ranked;
  if (top === undefined || top.hits < lex.minHits) return "unknown";
  return second !== undefined && second.hits === top.hits ? "unknown" : top.family;
}
