// The motion plan (calm-accessibility R7, P54): one pure function of stage, mode and the media query.
import type { Stage } from "@keen/engine";
export type MotionView = "station" | "guardian" | "other";
export type MotionInput = Readonly<{ stage: Stage; mode: "night" | "day"; reduced: boolean; view: MotionView }>;
export type MotionPlan = Readonly<{ ambient: boolean; transitionMs: 0 | 200 | 300 | 400; maxAnimated: 0 | 1 | 3; maxFlashHz: 0 | 3 }>;
const STILL: MotionPlan = { ambient: false, transitionMs: 0, maxAnimated: 0, maxFlashHz: 0 };
/**
 * Still under reduced motion and in calm mode. Otherwise the station moves one thing at a time and
 * draws no ambient layer; the guardian and Replay views get ambient layers from stage 1 and may move
 * three things; everything else moves one thing. State changes take 300 ms, inside 200 to 400.
 */
export function motionPlan(input: MotionInput): MotionPlan {
  if (input.reduced || input.mode === "day") return STILL;
  if (input.view === "guardian") return { ambient: input.stage >= 1, transitionMs: 300, maxAnimated: 3, maxFlashHz: 3 };
  return { ambient: false, transitionMs: 300, maxAnimated: 1, maxFlashHz: 3 };
}
