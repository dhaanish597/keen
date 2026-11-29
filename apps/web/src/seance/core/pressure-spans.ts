// Display only (D55): where an URGENCY_THREAT phrase sits in a line the séance already holds. The
// relay carries no evidence, so the page runs the engine's own matcher over the redacted line. The
// result is never an input to `seanceStep`, the stage or the risk.
import { matchUtterance, type EngineConfig, type Utterance } from "@keen/engine";
export type Span = Readonly<{ start: number; end: number }>;
export function pressureSpans(u: Utterance, config: EngineConfig): readonly Span[] {
  const hit = matchUtterance(u, config).find((signal) => signal.type === "URGENCY_THREAT");
  if (hit === undefined) return [];
  const start = u.text.indexOf(hit.evidence);
  return start < 0 ? [] : [{ start, end: start + hit.evidence.length }];
}
