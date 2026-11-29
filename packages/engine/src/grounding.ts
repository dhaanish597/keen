// Model output is an untrusted proposal. A candidate counts only if it quotes the
// redacted text it claims to come from (requirement 4); the rules decide the rest.
import type { Weights } from "./config/weights-schema.ts";
import type { Signal, Utterance } from "./signals.ts";

// Keeps llm candidates whose utterance is in the window and whose evidence is a verbatim
// substring of that utterance's text. The Worker calls this without any confidence filter.
export function groundSignals(
  candidates: readonly Signal[],
  window: readonly Utterance[],
): readonly Signal[] {
  const texts = new Map(window.map((u) => [u.id, u.text] as const));
  return candidates.filter((c) => {
    if (c.source !== "llm" || c.evidence === "") return false;
    return texts.get(c.utteranceId)?.includes(c.evidence) === true;
  });
}

function confirmedByOther(candidate: Signal, grounded: readonly Signal[], lexicon: readonly Signal[]): boolean {
  if (lexicon.some((l) => l.type === candidate.type)) return true;
  return grounded.some((g) => g.type === candidate.type && g.utteranceId !== candidate.utteranceId);
}

// Applies the confidence rule to grounded candidates. A candidate at or above
// `llmMinConfidence` is kept. A lower one is kept only when the window also has a lexicon
// signal of its type, or a grounded candidate of its type from another utterance. Kept
// signals keep their own confidence.
export function confirmSignals(
  grounded: readonly Signal[],
  lexicon: readonly Signal[],
  weights: Weights,
): readonly Signal[] {
  return grounded.filter(
    (c) => c.confidence >= weights.llmMinConfidence || confirmedByOther(c, grounded, lexicon),
  );
}
