// The rehearsal score (replay-graveyard 11.3). A rehearsal is practice, so the score is the share of
// safe choices, weighted. Weights and bands live in rehearsal-weights.json, not here. All arithmetic is
// on integers, so the result is exact and a safe choice can never lower it (P20).
import { z } from "zod";
import type { Stage } from "@keen/engine";
export type Behaviour = Readonly<{ kind: "rite" | "hang_up" | "risky"; stage: Exclude<Stage, 0> }>;
export type RehearsalWeights = Readonly<{ rite: number; hang_up: number; risky: number }>;
const Weight = z.int().min(0).max(1000);
const Percent = z.int().min(0).max(100);
export const WeightsFileSchema = z
  .object({
    version: z.int().min(1),
    weights: z.object({ rite: Weight, hang_up: Weight, risky: Weight }).strict(),
    bands: z.object({ steady: Percent, learning: Percent }).strict(),
  })
  .strict()
  .refine((file) => file.bands.steady > file.bands.learning, { message: "steady must be above learning" });
export type WeightsFile = z.infer<typeof WeightsFileSchema>;
export const parseWeights = (value: unknown): WeightsFile => WeightsFileSchema.parse(value);
const SAFE_KINDS: ReadonlySet<Behaviour["kind"]> = new Set(["rite", "hang_up"]);
/** `round(100 * safe / (safe + risky))`, half up, or 0 when nothing carries weight. */
export function rehearsalScore(behaviours: readonly Behaviour[], weights: RehearsalWeights): number {
  let safe = 0;
  let total = 0;
  for (const behaviour of behaviours) {
    const weight = weights[behaviour.kind];
    total += weight;
    if (SAFE_KINDS.has(behaviour.kind)) safe += weight;
  }
  return total === 0 ? 0 : Math.floor((200 * safe + total) / (2 * total));
}
export type FeedbackBand = "steady" | "learning" | "practice";
export function feedbackBand(score: number, bands: WeightsFile["bands"]): FeedbackBand {
  if (score >= bands.steady) return "steady";
  return score >= bands.learning ? "learning" : "practice";
}
