// Request and response schemas for the switchboard routes (stations, pairing, sessions, guardians).
import { z } from "zod";
import { LangSchema, SessionIdSchema } from "../api.ts";
import { GidSchema } from "./room-messages.ts";
import { NICKNAME_MAX, parseNickname } from "./nickname.ts";
export const StationIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16}$/);
export const PairingCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const NicknameSchema = z.string().max(200).transform((value, ctx) => {
  const nickname = parseNickname(value);
  if (nickname === null) {
    ctx.issues.push({ code: "custom", message: "nickname", input: value });
    return z.NEVER;
  }
  return nickname;
});
const ChannelSchema = z.enum(["telegram", "seance"]);
export const GuardianSummarySchema = z.object({
  gid: GidSchema, channel: ChannelSchema, createdAt: z.int().nonnegative(),
}).strict();
export const StationCreateRequestSchema = z.object({ nickname: NicknameSchema, lang: LangSchema }).strict();
export const StationCreateResponseSchema = z.object({
  ok: z.literal(true), stationId: StationIdSchema, stationCredential: z.string().min(1),
  nickname: z.string().min(1).max(NICKNAME_MAX * 4), lang: LangSchema,
}).strict();
export const StationMeResponseSchema = z.object({
  ok: z.literal(true), stationId: StationIdSchema, nickname: z.string().min(1), lang: LangSchema,
  guardians: z.array(GuardianSummarySchema).max(5),
}).strict();
export const PairingCodeResponseSchema = z.object({
  ok: z.literal(true), code: PairingCodeSchema, pairUrl: z.url(), telegramUrl: z.url(),
  expiresAt: z.int().nonnegative(),
}).strict();
export const PairRequestSchema = z.object({ code: PairingCodeSchema, lang: LangSchema }).strict();
export const PairResponseSchema = z.object({
  ok: z.literal(true), gid: GidSchema, guardianKey: z.string().min(1), nickname: z.string().min(1),
  stationId: StationIdSchema,
}).strict();
export const SessionCreateRequestSchema = z.object({ mode: z.enum(["live", "demo"]), lang: LangSchema }).strict();
const SessionCommon = {
  ok: z.literal(true), sessionId: SessionIdSchema, expiresAt: z.int().nonnegative(),
  stationToken: z.string().min(1),
};
export const SessionCreateResponseSchema = z.discriminatedUnion("mode", [
  z.object({ ...SessionCommon, mode: z.literal("live"), guardians: z.array(GuardianSummarySchema).max(5) }).strict(),
  z.object({ ...SessionCommon, mode: z.literal("demo"), demoGuardianUrl: z.url() }).strict(),
]);
export const GuardianLiveResponseSchema = z.union([
  z.object({ ok: z.literal(true), live: z.literal(false) }).strict(),
  z.object({
    ok: z.literal(true), live: z.literal(true), sessionId: SessionIdSchema,
    guardianToken: z.string().min(1), expiresAt: z.int().nonnegative(),
  }).strict(),
]);
export const SeanceStatusResponseSchema = z.object({
  ok: z.literal(true), state: z.enum(["live", "ended"]),
}).strict();
export const ErrorResponseSchema = z.object({ ok: z.literal(false), error: z.string().min(1).max(200) }).strict();
export type StationCreateRequest = z.infer<typeof StationCreateRequestSchema>;
export type StationCreateResponse = z.infer<typeof StationCreateResponseSchema>;
export type StationMeResponse = z.infer<typeof StationMeResponseSchema>;
export type PairingCodeResponse = z.infer<typeof PairingCodeResponseSchema>;
export type PairRequest = z.infer<typeof PairRequestSchema>;
export type PairResponse = z.infer<typeof PairResponseSchema>;
export type SessionCreateRequest = z.infer<typeof SessionCreateRequestSchema>;
export type SessionCreateResponse = z.infer<typeof SessionCreateResponseSchema>;
export type GuardianLiveResponse = z.infer<typeof GuardianLiveResponseSchema>;
export type SeanceStatusResponse = z.infer<typeof SeanceStatusResponseSchema>;
export type GuardianSummary = z.infer<typeof GuardianSummarySchema>;
