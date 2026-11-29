// Risk: one number from the session's fused set. Every term added for a scam signal is
// non-negative, a stage-5 type can only remove the legit discount, and max, rounding and
// clamping are monotone, so adding a scam signal never lowers risk (P02).
import type { Weights } from "./config/weights-schema.ts";
import type { Fused } from "./fusion.ts";
import { SCAM_TYPES, STAGE_FIVE_TYPES, type SignalType } from "./signals.ts";

const MAX_RISK = 100;
const HALF = 0.5;

function present(fused: Fused, types: readonly SignalType[]): boolean {
  return types.every((type) => fused[type] !== undefined);
}

// The legit discount applies when LEGIT_MARKER is present and no stage-5 type is.
export function legitDiscountApplies(fused: Fused): boolean {
  return fused.LEGIT_MARKER !== undefined && !STAGE_FIVE_TYPES.some((t) => fused[t] !== undefined);
}

function baseSum(fused: Fused, weights: Weights): number {
  let sum = 0;
  for (const type of SCAM_TYPES) {
    const signal = fused[type];
    if (signal !== undefined) sum += weights.base[type] * signal.confidence;
  }
  return sum;
}

function bonusSum(fused: Fused, weights: Weights): number {
  let sum = 0;
  for (const combination of weights.combinations) {
    if (present(fused, combination.types)) sum += combination.bonus;
  }
  return sum;
}

function discount(fused: Fused, weights: Weights): number {
  const legit = fused.LEGIT_MARKER;
  if (legit === undefined || !legitDiscountApplies(fused)) return 0;
  return weights.legitDiscount * legit.confidence;
}

function floorOf(fused: Fused, weights: Weights): number {
  let floor = 0;
  for (const type of SCAM_TYPES) {
    if (fused[type] !== undefined) floor = Math.max(floor, weights.floors[type] ?? 0);
  }
  for (const combination of weights.combinations) {
    if (present(fused, combination.types)) floor = Math.max(floor, combination.floor);
  }
  return floor;
}

export function computeRisk(fused: Fused, weights: Weights): number {
  const score = baseSum(fused, weights) + bonusSum(fused, weights) - discount(fused, weights);
  const raw = Math.max(score, floorOf(fused, weights));
  return Math.min(MAX_RISK, Math.max(0, Math.floor(raw + HALF)));
}
