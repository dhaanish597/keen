// How the station gets quieter as the call gets worse (live-station R7): one number per rule, so
// the screen and its tests read the same table.
import type { Stage } from "@keen/engine";
/** Calm mode ("Day Exchange") adds 25% to every station size. */
export const CALM_SCALE = 1.25;
const BORDER_PX: Readonly<Record<Stage, number>> = { 0: 0, 1: 2, 2: 4, 3: 6, 4: 8, 5: 16 };
/** Stage 4 and after add 10% to the text and hide the secondary panels. */
export const PRESSURE_STAGE: Stage = 4;
export const PRESSURE_SCALE = 1.1;
/** The rim takes the stage colour (one CSS variable per stage, index.css); the keen card's border is black. */
export const borderColour = (stage: Stage): string =>
  stage === 0 ? "currentColor" : stage === 5 ? "var(--color-mourning)" : `var(--color-stage-${stage})`;
export const borderPx = (stage: Stage): number => BORDER_PX[stage];
export const isPressure = (stage: Stage): boolean => stage >= PRESSURE_STAGE;
export const scaleFor = (calm: boolean, stage: Stage): number =>
  (calm ? CALM_SCALE : 1) * (isPressure(stage) ? PRESSURE_SCALE : 1);
/** The only animated element is the border (200 to 400 ms). Calm mode and reduced motion stop it. */
export const motionFor = (options: Readonly<{ calm: boolean; reduced: boolean }>): "border" | "none" =>
  options.calm || options.reduced ? "none" : "border";
