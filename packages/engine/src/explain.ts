// Explanations are keys, never free text. The UI translates them; model text never reaches a
// verdict. Order: fully present combinations, scam types by stage descending, then the legit
// key when its discount applied, cut to `explanationMaxItems`.
import type { CombinationId, Weights } from "./config/weights-schema.ts";
import type { Fused } from "./fusion.ts";
import { legitDiscountApplies } from "./risk.ts";
import { SCAM_TYPES, STAGE_OF, type ScamType } from "./signals.ts";

export const EXPLANATION_KEYS = [
  "explain.combo.authority_payment",
  "explain.combo.authority_isolation",
  "explain.combo.isolation_extraction",
  "explain.signal.authority_claim",
  "explain.signal.accusation",
  "explain.signal.isolation_demand",
  "explain.signal.urgency_threat",
  "explain.signal.verification_pretext",
  "explain.signal.credential_request",
  "explain.signal.remote_access",
  "explain.signal.payment_demand",
  "explain.signal.promise_of_gain",
  "explain.signal.emotional_lever",
  "explain.legit",
  "explain.none",
] as const;

export type ExplanationKey = (typeof EXPLANATION_KEYS)[number];

const COMBINATION_KEY: Readonly<Record<CombinationId, ExplanationKey>> = {
  authority_payment: "explain.combo.authority_payment",
  authority_isolation: "explain.combo.authority_isolation",
  isolation_extraction: "explain.combo.isolation_extraction",
};

const SIGNAL_KEY: Readonly<Record<ScamType, ExplanationKey>> = {
  AUTHORITY_CLAIM: "explain.signal.authority_claim",
  ACCUSATION: "explain.signal.accusation",
  ISOLATION_DEMAND: "explain.signal.isolation_demand",
  URGENCY_THREAT: "explain.signal.urgency_threat",
  VERIFICATION_PRETEXT: "explain.signal.verification_pretext",
  CREDENTIAL_REQUEST: "explain.signal.credential_request",
  REMOTE_ACCESS: "explain.signal.remote_access",
  PAYMENT_DEMAND: "explain.signal.payment_demand",
  PROMISE_OF_GAIN: "explain.signal.promise_of_gain",
  EMOTIONAL_LEVER: "explain.signal.emotional_lever",
};

function comboKeys(fused: Fused, weights: Weights): readonly ExplanationKey[] {
  return weights.combinations
    .filter((c) => c.types.every((t) => fused[t] !== undefined))
    .map((c) => COMBINATION_KEY[c.id]);
}

// Stage descending; the stable sort keeps SIGNAL_TYPES order within a stage.
function signalKeys(fused: Fused): readonly ExplanationKey[] {
  return SCAM_TYPES.filter((t) => fused[t] !== undefined)
    .toSorted((a, b) => STAGE_OF[b] - STAGE_OF[a])
    .map((t) => SIGNAL_KEY[t]);
}

export function explain(fused: Fused, weights: Weights): readonly ExplanationKey[] {
  const keys: ExplanationKey[] = [...comboKeys(fused, weights), ...signalKeys(fused)];
  if (legitDiscountApplies(fused)) keys.push("explain.legit");
  if (keys.length === 0) return ["explain.none"];
  return keys.slice(0, weights.explanationMaxItems);
}
