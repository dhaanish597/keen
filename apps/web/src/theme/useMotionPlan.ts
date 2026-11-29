import type { Stage } from "@keen/engine";
import { useReducedMotion } from "../hooks/useReducedMotion.ts";
import { useMode } from "./ModeProvider.tsx";
import { motionPlan, type MotionPlan, type MotionView } from "./motion.ts";
/** The plan for this screen: calm mode and the system's reduced-motion setting feed the pure function (R7.3). */
export function useMotionPlan(stage: Stage, view: MotionView): MotionPlan {
  const reduced = useReducedMotion();
  const { mode } = useMode();
  return motionPlan({ stage, mode, reduced, view });
}
