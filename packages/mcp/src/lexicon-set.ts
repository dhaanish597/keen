// The lexicon as it is on disk, read through the RepoReader: the 11 type files, weights and
// variants. propose_lexicon_phrase checks a candidate against this, not against the copy that
// was bundled when the server started.
import { LexiconFileSchema, SIGNAL_TYPES, VariantsSchema, tokenize } from "@keen/engine";
import type { LexiconFile, RawConfig, SignalType, Variants } from "@keen/engine";
import { LANGUAGE_LISTS } from "@keen/engine";
import type { RepoReader } from "./repo-reader.ts";
export interface LexiconSet {
  readonly files: Readonly<Record<SignalType, LexiconFile>>;
  readonly texts: Readonly<Record<SignalType, string>>;
  readonly variants: Variants;
  readonly raw: RawConfig;
}
function parseJson(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
// "no_checkout" without a reader, "invalid" when a file is missing or does not parse.
export function loadLexiconSet(repo: RepoReader): LexiconSet | "no_checkout" | "invalid" {
  const listed = repo.lexiconFiles();
  if (listed === null) return "no_checkout";
  const text = new Map(listed.map((f) => [f.name, f.text]));
  const variants = VariantsSchema.safeParse(parseJson(text.get("variants.json")));
  const weights = parseJson(text.get("weights.json"));
  const files: Partial<Record<SignalType, LexiconFile>> = {};
  const texts: Partial<Record<SignalType, string>> = {};
  const rawLexicon: Record<string, unknown> = {};
  for (const type of SIGNAL_TYPES) {
    const body = text.get(`${type}.json`);
    const parsed = LexiconFileSchema.safeParse(parseJson(body));
    if (!parsed.success || body === undefined) return "invalid";
    files[type] = parsed.data;
    texts[type] = body;
    rawLexicon[type] = parseJson(body);
  }
  if (!variants.success || weights === undefined) return "invalid";
  return {
    files: files as Record<SignalType, LexiconFile>,
    texts: texts as Record<SignalType, string>,
    variants: variants.data,
    raw: { lexicon: rawLexicon, weights, variants: parseJson(text.get("variants.json")) },
  };
}
// Every normalised phrase in every list of every type, as the token sequence joined by spaces.
export function existingKeys(set: LexiconSet): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const type of SIGNAL_TYPES) {
    for (const list of LANGUAGE_LISTS) {
      for (const phrase of set.files[type].phrases[list]) {
        keys.add(tokenize(phrase, set.variants).map((t) => t.norm).join(" "));
      }
    }
  }
  return keys;
}
