// Call summary and tombstone body (replay-graveyard 7.1, 7.2). A summary is built from engine state
// only: stage numbers, explanation keys and a family guess. No text from the call is copied into it
// (P43); the texts are read once to guess the family and then dropped.
import type { Lang } from "../api.ts";
import type { ExplanationKey } from "../explain.ts";
import { STAGE_OF, type SignalType, type Stage } from "../signals.ts";
import type { FamilyGuess } from "./families.ts";
import { FAMILY_LEXICON, guessFamily, type FamilyLexicon } from "./family-guess.ts";
import { TOMBSTONE_LIMITS, TombstoneSubmitSchema, type TombstoneSubmit } from "./schema.ts";
/** The parts of a verdict a summary reads. The room verdict and the station's own verdict both have them. */
export type SummaryVerdict = Readonly<{
  stage: Stage;
  explanation: readonly ExplanationKey[];
  signalTypes: readonly SignalType[];
}>;
export type TrailStage = 1 | 2 | 3 | 4 | 5;
export type CallSummary = Readonly<{
  maxStage: Stage;
  trail: readonly TrailStage[];
  explanation: readonly ExplanationKey[];
  family: FamilyGuess;
}>;
const isTrailStage = (stage: Stage): stage is TrailStage => stage >= 1;
/**
 * Stages in the order their first signal appeared, each once. `history` holds, per verdict, the signal
 * types present so far. LEGIT_MARKER raises no stage and is ignored. Types that first appear in the
 * same verdict are listed by stage, lowest first, so the trail is deterministic.
 */
export function stageTrail(history: readonly (readonly SignalType[])[]): readonly TrailStage[] {
  const trail: TrailStage[] = [];
  for (const types of history) {
    const stages = types.map((type) => STAGE_OF[type]).filter(isTrailStage).toSorted((a, b) => a - b);
    for (const stage of stages) if (!trail.includes(stage)) trail.push(stage);
  }
  return trail;
}
export function buildCallSummary(
  input: Readonly<{ verdicts: readonly SummaryVerdict[]; redactedTexts: readonly string[] }>,
  families: FamilyLexicon = FAMILY_LEXICON,
): CallSummary {
  const { verdicts, redactedTexts } = input;
  const last = verdicts.at(-1);
  return {
    maxStage: Math.max(0, ...verdicts.map((verdict) => verdict.stage)) as Stage,
    trail: stageTrail(verdicts.map((verdict) => verdict.signalTypes)),
    explanation: (last?.explanation ?? ["explain.none"]).slice(0, TOMBSTONE_LIMITS.maxExplanation),
    family: guessFamily(redactedTexts, families),
  };
}
/** The body of `POST /api/graveyard`, or null when the call did not reach stage 3 or the parts disagree. */
export function toTombstone(
  summary: CallSummary,
  extra: Readonly<{ lang: Lang; day: string; source: "live" | "replay" }>,
): TombstoneSubmit | null {
  const parsed = TombstoneSubmitSchema.safeParse({ ...summary, ...extra });
  return parsed.success ? parsed.data : null;
}
