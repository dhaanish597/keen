// Demo scripts (replay-graveyard 1.2): purpose-written synthetic calls in packages/corpus/demo/.
// The shape mirrors packages/corpus/SCHEMA.md plus a `demo` block. Replay plays them; nothing here
// reads the corpus data folders.
import { z } from "zod";
import { LangSchema } from "../api.ts";
import { FAMILIES } from "../graveyard/families.ts";
export const WORDS_PER_S = 2.5;
export const TURN_GAP_MS = 300;
export const DEMO_BENIGN_KINDS = [
  "bank_callback",
  "delivery",
  "appointment",
  "insurance",
  "family",
  "utility",
] as const;
export const DEMO_LIMITS = { minTurns: 6, maxTurns: 24, maxCallerTurns: 10, maxRunS2x: 75 } as const;
const TurnSchema = z
  .object({ speaker: z.enum(["caller", "user"]), text: z.string().min(1), t: z.number().min(0) })
  .strict();
const StageMarkSchema = z.object({ turn: z.int().min(0), stage: z.int().min(1).max(5) }).strict();
const DemoBlockSchema = z
  .object({
    titleKey: z.string().regex(/^replay\.script\.[a-z_]+$/),
    expected: z
      .object({ maxStage: z.int().min(0).max(5), cutIn: z.boolean(), keen: z.boolean() })
      .strict(),
  })
  .strict();
const ID_SHAPE = /^demo-(?:[a-z_]+|benign-[a-z_]+)-(?:en|hi|ta)-\d{2}$/;
type IdParts = Readonly<{ id: string; family: string; lang: string; benign_kind?: string | undefined }>;
function idMatches(s: IdParts): boolean {
  const stem = s.family === "benign" ? `demo-benign-${s.benign_kind ?? ""}-${s.lang}-` : `demo-${s.family}-${s.lang}-`;
  return s.id.startsWith(stem) && /^\d{2}$/.test(s.id.slice(stem.length));
}
export const DemoScriptSchema = z
  .object({
    id: z.string().regex(ID_SHAPE),
    family: z.enum([...FAMILIES, "benign"]),
    lang: LangSchema,
    script: z.enum(["latin", "native", "mixed"]),
    label: z.enum(["scam", "benign"]),
    turns: z.array(TurnSchema).min(DEMO_LIMITS.minTurns).max(DEMO_LIMITS.maxTurns),
    stage_marks: z.array(StageMarkSchema),
    money_turn: z.int().min(0).nullable(),
    benign_kind: z.enum(DEMO_BENIGN_KINDS).optional(),
    review: z.enum(["pending", "done"]),
    notes: z.string().optional(),
    demo: DemoBlockSchema,
  })
  .strict()
  .refine(idMatches, { message: "id must be demo-<family>-<lang>-<nn> or demo-benign-<kind>-<lang>-<nn>" })
  .refine((s) => (s.family === "benign") === (s.label === "benign") && (s.benign_kind !== undefined) === (s.label === "benign"), {
    message: "label, family and benign_kind must agree",
  });
export type DemoScript = Readonly<z.infer<typeof DemoScriptSchema>>;
export type Speed = 1 | 2;
// Speech rate used by the caller voice at each speed (replay-graveyard 3.2).
const RATE: Readonly<Record<Speed, number>> = { 1: 1, 2: 1.5 };
const USER_SECONDS_PER_WORD = 0.4;
const wordsOf = (text: string): number => text.trim().split(/\s+/).filter((w) => w !== "").length;
function showSeconds(turn: DemoScript["turns"][number], speed: Speed): number {
  const words = wordsOf(turn.text);
  return turn.speaker === "caller" ? words / (WORDS_PER_S * RATE[speed]) : (USER_SECONDS_PER_WORD * words) / speed;
}
/**
 * Seconds from the start of the call to the end of its last turn when played at `speed`. Turn i
 * starts after `(t_i - t_(i-1)) / speed` from the start of turn i-1, or `TURN_GAP_MS` after turn i-1
 * has finished showing, whichever is later (the same rule as the Replay timeline).
 */
export function estimateRunS(script: DemoScript, speed: Speed): number {
  const gapS = TURN_GAP_MS / 1000;
  let start = 0;
  let end = 0;
  script.turns.forEach((turn, i) => {
    const previous = script.turns[i - 1];
    start = previous === undefined ? 0 : Math.max(start + (turn.t - previous.t) / speed, end + gapS);
    end = start + showSeconds(turn, speed);
  });
  return end;
}
