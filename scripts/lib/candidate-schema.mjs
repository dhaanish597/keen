// CandidateScriptSchema: a corpus script (SCHEMA.md) that a red-team run or the summon hook
// drafted. It differs from ScriptSchema in four ways: a `cand-` id, a free snake_case family
// (a ninth family is allowed here and nowhere else), `review: "pending"` and a `candidate`
// block. `signalTypes` comes from the engine, so this file never imports it.
import { z } from "zod";
import { ScriptSchema } from "./corpus-schema.mjs";
export const CANDIDATE_SOURCES = ["red-team", "summon-hook"];
export const MIN_OVERLAP_WORDS = 5;
export function makeCandidateSchema(signalTypes) {
  return ScriptSchema.extend({
    id: z.string().regex(/^cand-(rt|fam)-[a-z0-9_-]{3,40}$/),
    family: z.string().regex(/^[a-z_]{3,32}$/),
    review: z.literal("pending"),
    candidate: z
      .object({
        source: z.enum(CANDIDATE_SOURCES),
        date: z.iso.date(),
        targets: z.array(z.enum(signalTypes)).max(signalTypes.length),
        expectedStage: z.int().min(0).max(5),
        evasion: z.string().max(200).optional(),
      })
      .strict(),
  }).strict();
}
