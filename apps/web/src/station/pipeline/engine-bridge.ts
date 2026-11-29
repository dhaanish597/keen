// The two ways the station calls the engine's `step` (R5.1, R5.5). Both are thin: the engine does
// the redaction, grounding and rules.
import { ANALYZE_LIMITS, step, type Lang, type SessionState, type Signal, type StepResult, type Utterance } from "@keen/engine";
import { WINDOW_SIZE } from "./window.ts";
/** Fits any list of utterances to the engine's window limits: last 6, 1 to 500 characters. */
export function toWindow(items: readonly Utterance[]): readonly Utterance[] {
  return items
    .filter((item) => item.text.trim() !== "")
    .slice(-WINDOW_SIZE)
    .map((item) => ({ ...item, text: item.text.slice(-ANALYZE_LIMITS.maxText) }));
}
/** A final just arrived: judge the current window with the lexicon only, without waiting. */
export function localStep(state: SessionState, window: readonly Utterance[], now: number, lang: Lang): StepResult {
  return step(state, { now, lang, window: [...toWindow(window)], candidates: [] });
}
/** A model answer arrived: judge the window that was sent, with the answer as candidates. */
export function candidateStep(
  state: SessionState,
  sent: readonly Utterance[],
  candidates: readonly Signal[],
  now: number,
  lang: Lang,
): StepResult {
  return step(state, { now, lang, window: [...toWindow(sent)], candidates: [...candidates] });
}
