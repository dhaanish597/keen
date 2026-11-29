// Tombstone schemas (replay-graveyard 7.2, 8.2, 10.1). A tombstone is keys and numbers: a family,
// stages, explanation keys, a language, a day and a source. No field holds free text, so a tombstone
// cannot carry caller words even if a client tried (P43).
import { z } from "zod";
import { LangSchema } from "../api.ts";
import { EXPLANATION_KEYS } from "../explain.ts";
import { FAMILY_OR_UNKNOWN } from "./families.ts";
export const TOMBSTONE_LIMITS = { maxTrail: 5, maxExplanation: 3, pageSize: 20, pendingPageSize: 50 } as const;
const TrailStageSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
const MaxStageSchema = z.union([z.literal(3), z.literal(4), z.literal(5)]);
const SubmitShape = {
  family: z.enum(FAMILY_OR_UNKNOWN),
  maxStage: MaxStageSchema,
  trail: z.array(TrailStageSchema).min(1).max(TOMBSTONE_LIMITS.maxTrail),
  explanation: z.array(z.enum(EXPLANATION_KEYS)).min(1).max(TOMBSTONE_LIMITS.maxExplanation),
  lang: LangSchema,
  day: z.iso.date(),
  source: z.enum(["live", "replay"]),
};
type Shape = Readonly<{ trail: readonly number[]; maxStage: number; explanation: readonly string[] }>;
const distinct = (values: readonly unknown[]): boolean => new Set(values).size === values.length;
const consistent = (t: Shape): boolean =>
  distinct(t.trail) && distinct(t.explanation) && Math.max(...t.trail) === t.maxStage;
const CONSISTENT = { message: "trail and explanation must be distinct and max(trail) must equal maxStage" };
export const TombstoneSubmitSchema = z.object(SubmitShape).strict().refine(consistent, CONSISTENT);
export const TombstoneIdSchema = z.string().regex(/^[A-Za-z0-9_-]{12}$/);
export const TombstoneSchema = z
  .object({
    ...SubmitShape,
    id: TombstoneIdSchema,
    status: z.enum(["pending", "approved"]),
    approvedDay: z.iso.date().nullable(),
  })
  .strict()
  .refine(consistent, CONSISTENT)
  .refine((t) => (t.status === "approved") === (t.approvedDay !== null), {
    message: "an approved tombstone has an approval day and a pending one has none",
  });
// A page cursor is the approval day and the id of the last row, so ordering is stable.
export const CursorSchema = z.string().max(64).regex(/^\d{4}-\d{2}-\d{2}\.[A-Za-z0-9_-]{12}$/);
export const GraveyardPageSchema = z
  .object({
    ok: z.literal(true),
    tombstones: z.array(TombstoneSchema).max(TOMBSTONE_LIMITS.pageSize),
    nextCursor: CursorSchema.nullable(),
  })
  .strict();
export const PendingListSchema = z
  .object({ ok: z.literal(true), tombstones: z.array(TombstoneSchema).max(TOMBSTONE_LIMITS.pendingPageSize) })
  .strict();
export type TombstoneSubmit = Readonly<z.infer<typeof TombstoneSubmitSchema>>;
export type Tombstone = Readonly<z.infer<typeof TombstoneSchema>>;
export type GraveyardPage = Readonly<z.infer<typeof GraveyardPageSchema>>;
