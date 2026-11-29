// Stage: the highest stage any present type raises, never lower than the previous stage.
import type { Fused } from "./fusion.ts";
import { SIGNAL_TYPES, STAGE_OF, type Stage } from "./signals.ts";

export function candidateStage(fused: Fused): Stage {
  let stage: Stage = 0;
  for (const type of SIGNAL_TYPES) {
    if (fused[type] !== undefined && STAGE_OF[type] > stage) stage = STAGE_OF[type];
  }
  return stage;
}

// The stage after a step. Stage 5 is absorbing because nothing is above it.
export function nextStage(previous: Stage, fused: Fused): Stage {
  return Math.max(previous, candidateStage(fused)) as Stage;
}
