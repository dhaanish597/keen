// Typed messages between a station, its guardians and the room (switchboard R9).
// The relay carries signal types and no evidence (D26).
import { z } from "zod";
import { IdSchema, VerdictSchema } from "../api.ts";
import type { Verdict } from "../api.ts";
import { SIGNAL_TYPES } from "../signals.ts";
import { NICKNAME_MAX } from "./nickname.ts";
export const MESSAGE_MAX_BYTES = 4096;
export const TRANSCRIPT_MAX = 50;
export const GidSchema = z.string().regex(/^[A-Za-z0-9_-]{12}$/);
/** The real stage of the verdict when the taar fired (0 to 5), or 5 for the keen. 0 is a taar raised by risk alone. */
const AlertStageSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
const ALERT_LABEL_KEYS = ["taar.label.risk", "stage.1.plain", "stage.2.plain", "stage.3.plain", "stage.4.plain", "stage.5.plain"] as const;
export type AlertLabelKey = (typeof ALERT_LABEL_KEYS)[number];
/** The one place that maps an alert's stage to its label key: stage 0 has no stage label, so it is neutral. */
export const alertLabelKey = (stage: z.infer<typeof AlertStageSchema>): AlertLabelKey => ALERT_LABEL_KEYS[stage];
const Text = z.string().max(500);
export const ROOM_ERROR_CODES = [
  "bad_message", "too_large", "not_allowed", "rate_limited", "no_session",
] as const;
export const RoomVerdictSchema = VerdictSchema.pick({
  stage: true, risk: true, cutIn: true, keen: true, explanation: true,
}).extend({ signalTypes: z.array(z.enum(SIGNAL_TYPES)).max(SIGNAL_TYPES.length) }).strict();
export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("utterance"), id: IdSchema, t: z.number().nonnegative(), text: Text }).strict(),
  z.object({ type: z.literal("verdict"), id: IdSchema, verdict: RoomVerdictSchema }).strict(),
  z.object({ type: z.literal("alert"), id: IdSchema, event: z.enum(["taar", "keen"]), stage: AlertStageSchema }).strict(),
  z.object({ type: z.literal("hangup_request"), id: IdSchema }).strict(),
  z.object({ type: z.literal("ack"), id: IdSchema, ref: IdSchema }).strict(),
  z.object({ type: z.literal("end_session"), id: IdSchema }).strict(),
]);
const UtteranceOut = z.object({ type: z.literal("utterance"), id: IdSchema, t: z.number().nonnegative(), text: Text }).strict();
export const GuardianReachSchema = z.object({
  gid: GidSchema, channel: z.enum(["seance", "telegram"]), reachable: z.boolean(),
}).strict();
/** What a séance page needs to know about its own call (seance-view R3.1). Never sent to a station. */
export const SeanceMetaSchema = z.object({
  nickname: z.string().min(1).max(NICKNAME_MAX * 2), mode: z.enum(["live", "demo"]), gid: GidSchema,
  expiresAt: z.int().nonnegative(),
}).strict();
export const ServerMessageSchema = z.discriminatedUnion("type", [
  UtteranceOut,
  z.object({ type: z.literal("verdict"), id: IdSchema, at: z.int().nonnegative(), verdict: RoomVerdictSchema }).strict(),
  z.object({
    type: z.literal("alert"), alertId: IdSchema, stage: AlertStageSchema, labelKey: z.enum(ALERT_LABEL_KEYS),
  }).strict().refine((m) => m.labelKey === alertLabelKey(m.stage), { message: "labelKey must be the label of the stage", path: ["labelKey"] }),
  z.object({
    type: z.literal("presence"), gid: GidSchema, channel: z.enum(["seance", "telegram"]),
    state: z.enum(["joined", "left", "paired", "unpaired"]),
  }).strict(),
  z.object({
    type: z.literal("guardian_notified"), alertId: IdSchema, via: z.enum(["telegram", "seance"]),
    at: z.int().nonnegative(),
  }).strict(),
  z.object({ type: z.literal("hangup_request"), id: IdSchema }).strict(),
  z.object({ type: z.literal("ack"), ref: IdSchema }).strict(),
  z.object({
    type: z.literal("snapshot"), verdict: RoomVerdictSchema.nullable(), notified: z.boolean(),
    utterances: z.array(UtteranceOut).max(TRANSCRIPT_MAX), guardians: z.array(GuardianReachSchema).max(5),
    seance: SeanceMetaSchema.optional(),
  }).strict(),
  z.object({ type: z.literal("session_ended"), reason: z.enum(["station", "replaced", "expired"]) }).strict(),
  z.object({ type: z.literal("error"), code: z.enum(ROOM_ERROR_CODES) }).strict(),
]);
export type RoomVerdict = z.infer<typeof RoomVerdictSchema>;
export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
export type RoomErrorCode = (typeof ROOM_ERROR_CODES)[number];
export type AlertStage = z.infer<typeof AlertStageSchema>;
export type SeanceMeta = z.infer<typeof SeanceMetaSchema>;
export type GuardianReach = z.infer<typeof GuardianReachSchema>;
/** Drops evidence: keeps stage, risk, flags, explanation keys and the signal types. */
export function toRoomVerdict(verdict: Verdict): RoomVerdict {
  const types = [...new Set(verdict.signals.map((signal) => signal.type))];
  const { stage, risk, cutIn, keen, explanation } = verdict;
  return { stage, risk, cutIn, keen, explanation: [...explanation], signalTypes: types };
}
