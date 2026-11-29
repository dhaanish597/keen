// Ghost callers for Rehearsal-lite (replay-graveyard 10.2, R11.1). Pure over train entries: scam scripts
// with review "done", one per family and language, plus one default per language. Reads nothing itself,
// so the CLI decides what is read: train only. A script that is not in train can never get in.
import { z } from "zod";
import { FAMILIES, LANGS } from "./corpus-schema.mjs";

export const DEFAULT_FAMILY = "digital_arrest";
const TurnSchema = z.object({ speaker: z.enum(["caller", "user"]), text: z.string().min(1) }).strict();
const GhostSchema = z.object({
  id: z.string().min(1), family: z.enum(FAMILIES), lang: z.enum(LANGS), script: z.enum(["latin", "native", "mixed"]),
  turns: z.array(TurnSchema).min(6), marks: z.array(z.object({ turn: z.int().min(0), stage: z.int().min(1).max(5) }).strict()),
}).strict();
export const GhostFileSchema = z.object({
  version: z.literal(1), source: z.literal("train"),
  defaults: z.partialRecord(z.enum(LANGS), z.string().min(1)), ghosts: z.array(GhostSchema),
}).strict();

const isReviewedScam = (script) => script?.label === "scam" && script.review === "done" && FAMILIES.includes(script.family);
const toGhost = (s) => ({
  id: s.id, family: s.family, lang: s.lang, script: s.script,
  turns: s.turns.map(({ speaker, text }) => ({ speaker, text })),
  marks: s.stage_marks.map(({ turn, stage }) => ({ turn, stage })),
});

function defaultsOf(ghosts) {
  const out = {};
  for (const lang of LANGS) {
    const mine = ghosts.filter((g) => g.lang === lang);
    const pick = mine.find((g) => g.family === DEFAULT_FAMILY) ?? FAMILIES.map((f) => mine.find((g) => g.family === f)).find(Boolean);
    if (pick !== undefined) out[lang] = pick.id;
  }
  return out;
}

/** @param {readonly { value?: any }[]} trainEntries the parsed lines of data/train */
export function buildGhosts(trainEntries) {
  const scripts = trainEntries.map((e) => e.value).filter(isReviewedScam).toSorted((a, b) => a.id.localeCompare(b.id));
  const ghosts = [];
  for (const lang of LANGS) {
    for (const family of FAMILIES) {
      const first = scripts.find((s) => s.lang === lang && s.family === family);
      if (first !== undefined) ghosts.push(toGhost(first));
    }
  }
  return { version: 1, source: "train", defaults: defaultsOf(ghosts), ghosts };
}

/** Failures of a ghost file: `{ rule, detail? }`. Details are ids, never turn text. */
export function checkGhosts(file, trainIds) {
  const parsed = GhostFileSchema.safeParse(file);
  if (!parsed.success) return [{ rule: "schema" }];
  const ids = new Set(parsed.data.ghosts.map((g) => g.id));
  const notTrain = parsed.data.ghosts.filter((g) => !trainIds.has(g.id)).map((g) => ({ rule: "not-train", detail: g.id }));
  const missing = Object.values(parsed.data.defaults).filter((id) => !ids.has(id)).map((id) => ({ rule: "default-missing", detail: id }));
  return [...notTrain, ...missing];
}
