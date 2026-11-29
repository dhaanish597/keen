import type { Weights } from "@keen/engine";
export type RiskBand = "low" | "raised" | "high";
/** Low below the cut-in risk, raised from it, high from the keen risk: read from the engine weights. */
export function riskBand(risk: number, weights: Pick<Weights, "thresholds">): RiskBand {
  if (risk >= weights.thresholds.keen.risk) return "high";
  return risk >= weights.thresholds.cutIn.risk ? "raised" : "low";
}
