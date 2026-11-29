// Schema for lexicon/weights.json. Weights, bonuses, floors and the legit discount can be
// tuned on dev; the warning thresholds, the model confidence bar and the hard-rule floors
// are pinned here so tuning cannot quietly move them (requirement 2.3).
import { z } from "zod";
import { SCAM_TYPES } from "../signals.ts";

export const COMBINATION_IDS = [
  "authority_payment",
  "authority_isolation",
  "isolation_extraction",
] as const;
export type CombinationId = (typeof COMBINATION_IDS)[number];

const points = z.number().min(0).max(100);
const floorValue = z.int().min(0).max(100);
const scamType = z.enum(SCAM_TYPES);

const CombinationSchema = z
  .object({
    id: z.enum(COMBINATION_IDS),
    types: z.array(scamType).min(2),
    bonus: points,
    floor: floorValue,
  })
  .strict();

const FloorsSchema = z
  .object({
    AUTHORITY_CLAIM: floorValue.optional(),
    ACCUSATION: floorValue.optional(),
    ISOLATION_DEMAND: z.int().min(50).max(100),
    URGENCY_THREAT: floorValue.optional(),
    VERIFICATION_PRETEXT: floorValue.optional(),
    CREDENTIAL_REQUEST: z.int().min(70).max(100),
    REMOTE_ACCESS: z.int().min(70).max(100),
    PAYMENT_DEMAND: floorValue.optional(),
    PROMISE_OF_GAIN: floorValue.optional(),
    EMOTIONAL_LEVER: floorValue.optional(),
  })
  .strict();

const AUTHORITY_PAYMENT_TYPES = ["AUTHORITY_CLAIM", "PAYMENT_DEMAND"] as const;
const AUTHORITY_PAYMENT_FLOOR = 85;

type Combination = z.infer<typeof CombinationSchema>;

function isAuthorityPayment(c: Combination): boolean {
  return (
    c.types.length === AUTHORITY_PAYMENT_TYPES.length &&
    AUTHORITY_PAYMENT_TYPES.every((t) => c.types.includes(t))
  );
}

function checkCombinations(
  combinations: readonly Combination[],
  ctx: z.RefinementCtx,
): void {
  const ids = new Set<string>();
  combinations.forEach((c, index) => {
    if (ids.has(c.id)) {
      ctx.addIssue({ code: "custom", path: ["combinations", index, "id"], message: "duplicate id" });
    }
    ids.add(c.id);
    if (c.id === "authority_payment" && !isAuthorityPayment(c)) {
      ctx.addIssue({ code: "custom", path: ["combinations", index, "types"], message: "wrong types" });
    }
  });
  const index = combinations.findIndex((c) => c.id === "authority_payment");
  const found = combinations[index];
  if (found === undefined) {
    ctx.addIssue({ code: "custom", path: ["combinations"], message: "authority_payment missing" });
  } else if (found.floor < AUTHORITY_PAYMENT_FLOOR) {
    ctx.addIssue({ code: "custom", path: ["combinations", index, "floor"], message: "floor too low" });
  }
}

export const WeightsSchema = z
  .object({
    version: z.int().min(1),
    base: z.record(scamType, points),
    combinations: z.array(CombinationSchema),
    floors: FloorsSchema,
    legitDiscount: points,
    lexiconConfidence: z.number().gt(0).max(1),
    llmMinConfidence: z.literal(0.6),
    thresholds: z
      .object({
        cutIn: z.object({ stage: z.literal(3), risk: z.literal(50) }).strict(),
        keen: z.object({ stage: z.literal(5), risk: z.literal(70) }).strict(),
      })
      .strict(),
    explanationMaxItems: z.int().min(1).max(3),
  })
  .strict()
  .superRefine((weights, ctx) => checkCombinations(weights.combinations, ctx));

export type Weights = Readonly<z.infer<typeof WeightsSchema>>;
