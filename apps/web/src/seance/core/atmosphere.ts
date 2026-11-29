// What the séance adds around the text as the stage rises (seance-view R8, property P40). Pure.
// "She gets quieter as he gets louder": layers grow with the stage, stay faint and slow, and are
// gone in calm mode and under reduced motion. The underline is information, so it stays.
// ui-design Escalation (D104): stage 1 is the lamp only, grain from stage 2, the scorched edge (vignette) and
// the ringing jacks from stage 3, the pressure underline from stage 4.
import type { Stage } from "@keen/engine";
export type Layer = Readonly<{ opacity: number; loopS: number }>;
export type Atmosphere = Readonly<{
  grain: Layer | null; vignette: Layer | null; fog: Layer | null;
  ringJacks: Readonly<{ hz: number; cycles: number }> | null; pressureUnderline: boolean;
}>;
export const AMBIENT_LIMITS = { maxOpacity: 0.08, minLoopS: 20, maxLampHz: 0.5, maxFlashHz: 3 } as const;
const GRAIN: Layer = { opacity: 0.04, loopS: 24 };
const VIGNETTE: Layer = { opacity: 0.06, loopS: 60 };
const FOG: Layer = { opacity: 0.07, loopS: 40 };
const RING = { hz: 0.5, cycles: 4 } as const;
export type AtmosphereOptions = Readonly<{ calm: boolean; reducedMotion: boolean }>;
export function atmosphereFor(stage: Stage, opts: AtmosphereOptions): Atmosphere {
  const still = opts.calm || opts.reducedMotion;
  const pick = (layer: Layer, from: Stage): Layer | null => (!still && stage >= from ? layer : null);
  return {
    grain: pick(GRAIN, 2), vignette: pick(VIGNETTE, 3), fog: pick(FOG, 3),
    ringJacks: !still && stage >= 3 ? RING : null, pressureUnderline: stage >= 4,
  };
}
