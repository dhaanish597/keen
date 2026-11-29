// The ghost callers of Rehearsal-lite (replay-graveyard 11.1). The file is built from train scam scripts
// with review "done" by `node scripts/build-ghosts.mjs`; nothing here reads the corpus. Practice only: a
// ghost is never sent anywhere, and no model or session is involved.
import { FAMILIES, LangSchema, type FamilyGuess, type Lang } from "@keen/engine";
import { z } from "zod";
import ghostsRaw from "./ghosts.json" with { type: "json" };
const TurnSchema = z.object({ speaker: z.enum(["caller", "user"]), text: z.string().min(1) }).strict();
const GhostSchema = z
  .object({
    id: z.string().min(1),
    family: z.enum(FAMILIES),
    lang: LangSchema,
    script: z.enum(["latin", "native", "mixed"]),
    turns: z.array(TurnSchema).min(6),
    marks: z.array(z.object({ turn: z.int().min(0), stage: z.int().min(1).max(5) }).strict()),
  })
  .strict();
export const GhostFileSchema = z
  .object({
    version: z.literal(1),
    source: z.literal("train"),
    defaults: z.partialRecord(LangSchema, z.string().min(1)),
    ghosts: z.array(GhostSchema),
  })
  .strict();
export type Ghost = Readonly<z.infer<typeof GhostSchema>>;
export type GhostFile = Readonly<z.infer<typeof GhostFileSchema>>;
export const GHOSTS: GhostFile = GhostFileSchema.parse(ghostsRaw);
/** The family with most tombstones; a tie goes to the earlier family in the fixed order. */
export function mostBuriedFamily(buried: readonly FamilyGuess[]): (typeof FAMILIES)[number] | null {
  const counts = FAMILIES.map((family) => ({ family, n: buried.filter((b) => b === family).length }));
  const best = counts.reduce((top, c) => (c.n > top.n ? c : top), { family: FAMILIES[0], n: 0 });
  return best.n === 0 ? null : best.family;
}
export type GhostChoice = Readonly<{ ghost: Ghost; fellBackToEnglish: boolean }>;
export function chooseGhost(input: Readonly<{ lang: Lang; buried: readonly FamilyGuess[]; file?: GhostFile }>): GhostChoice | null {
  const file = input.file ?? GHOSTS;
  const lang: Lang = file.ghosts.some((g) => g.lang === input.lang) ? input.lang : "en";
  const mine = file.ghosts.filter((g) => g.lang === lang);
  const family = mostBuriedFamily(input.buried);
  const byFamily = family === null ? undefined : mine.find((g) => g.family === family);
  const byDefault = mine.find((g) => g.id === file.defaults[lang]);
  const ghost = byFamily ?? byDefault ?? mine[0];
  return ghost === undefined ? null : { ghost, fellBackToEnglish: lang !== input.lang };
}
