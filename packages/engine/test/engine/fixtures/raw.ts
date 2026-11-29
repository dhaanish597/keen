// Raw (unparsed) engine config for tests: bundled weights and variants plus lexicon files
// that the caller fills. Every call returns fresh objects, so tests can edit them freely.
import variantsJson from "../../../lexicon/variants.json" with { type: "json" };
import weightsJson from "../../../lexicon/weights.json" with { type: "json" };
import { SIGNAL_TYPES, type SignalType } from "../../../src/signals.ts";
import type { RawConfig } from "../../../src/config/load.ts";

export type PhraseLists = Partial<Record<"en" | "hi" | "ta" | "hinglish" | "tanglish", readonly string[]>>;

export function lexiconFile(type: SignalType, phrases: PhraseLists = {}): Record<string, unknown> {
  return {
    type,
    version: 1,
    sources: ["hand"],
    phrases: {
      en: [...(phrases.en ?? [])],
      hi: [...(phrases.hi ?? [])],
      ta: [...(phrases.ta ?? [])],
      hinglish: [...(phrases.hinglish ?? [])],
      tanglish: [...(phrases.tanglish ?? [])],
    },
  };
}

export function rawConfig(
  lists: Partial<Record<SignalType, PhraseLists>> = {},
): { lexicon: Record<string, unknown>; weights: unknown; variants: unknown } & RawConfig {
  const lexicon: Record<string, unknown> = {};
  for (const type of SIGNAL_TYPES) lexicon[type] = lexiconFile(type, lists[type]);
  return {
    lexicon,
    weights: JSON.parse(JSON.stringify(weightsJson)) as unknown,
    variants: JSON.parse(JSON.stringify(variantsJson)) as unknown,
  };
}
