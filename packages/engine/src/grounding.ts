// Model output is an untrusted proposal. A candidate counts only if it quotes the
// redacted text it claims to come from (requirement 4); the rules decide the rest.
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
