// Shared colour vocabulary of the art kit. Every colour is a CSS variable from index.css (check-tokens
// forbids literals), so calm mode, print and tests see one palette. Stage tones follow ui-design.md.
import type { Stage } from "@keen/engine";
export const TONES = ["plate", "cream", "exchange", "teal", "amber", "rust", "danger", "safe", "signal", "ink", "muted", "line"] as const;
export type Tone = (typeof TONES)[number];
export const INK = "var(--color-ink)";
export const PLATE = "var(--color-plate)";
export const SIGNAL = "var(--color-signal)";
export const LINE = "var(--color-line)";
export const CREAM = "var(--color-cream)";
/** The CSS colour of a tone, e.g. `var(--color-teal)`. */
export function toneColour(tone: Tone): string {
  return `var(--color-${tone})`;
}
const STAGE_TONES: readonly Tone[] = ["muted", "exchange", "teal", "amber", "rust", "danger"];
/** Stage 0 is neutral grey; stages 1 to 5 are exchange, teal, amber, rust and danger. */
export function stageTone(stage: Stage): Tone {
  return STAGE_TONES[stage] ?? "muted";
}
