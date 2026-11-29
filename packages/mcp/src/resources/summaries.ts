// Resource bodies: the signal enum and lexicon summaries, built from the bundled lexicon.
import { LANGUAGE_LISTS, SIGNAL_TYPES, STAGE_FIVE_TYPES, STAGE_OF } from "@keen/engine";
import type { SignalType } from "@keen/engine";
import { LEXICON_FILES } from "../bundled.ts";
import { explanationKeyOf, stageLabelKeyOf } from "../tools/signals.ts";
export function isSignalType(value: string): value is SignalType {
  return (SIGNAL_TYPES as readonly string[]).includes(value);
}
export function signalsBody(): Record<string, unknown> {
  return {
    signals: SIGNAL_TYPES.map((type) => ({
      type,
      stage: STAGE_OF[type],
      stageLabelKey: stageLabelKeyOf(type),
      explanationKey: explanationKeyOf(type),
      stageFive: (STAGE_FIVE_TYPES as readonly string[]).includes(type),
    })),
  };
}
export function lexiconSummary(type: SignalType): Record<string, unknown> {
  const file = LEXICON_FILES[type];
  return {
    type,
    version: file.version,
    phraseCounts: Object.fromEntries(LANGUAGE_LISTS.map((list) => [list, file.phrases[list].length])),
    review: file.review ?? {},
    trainSources: file.sources.filter((id) => id !== "hand").length,
  };
}
export function lexiconBody(): Record<string, unknown> {
  return { types: SIGNAL_TYPES.map(lexiconSummary) };
}
export function lexiconTypeBody(type: SignalType): Record<string, unknown> {
  return { ...lexiconSummary(type), phrases: LEXICON_FILES[type].phrases };
}
