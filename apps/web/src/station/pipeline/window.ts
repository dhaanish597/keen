import type { Utterance } from "@keen/engine";
/** The model and the room see the last 6 released utterances. */
export const WINDOW_SIZE = 6;
export function pushReleased(window: readonly Utterance[], items: readonly Utterance[]): readonly Utterance[] {
  return [...window, ...items].slice(-WINDOW_SIZE);
}
