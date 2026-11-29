// Room storage: two keys, `room` (everything but the transcript) and `transcript` (the latest 50
// redacted utterances). Both go with `storage.deleteAll()` at session end (R15.1). Stored values are
// parsed with zod on load, so a value from an older deploy cannot put the room in a bad state.
import { RoomVerdictSchema } from "@keen/engine/switchboard";
import { z } from "zod";
import { LangSchema } from "@keen/engine";
import type { RoomState, Session } from "./state.ts";
export interface KeyValue {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}
const Id = z.string().min(1).max(64);
const Guardian = z.object({
  gid: Id, kind: z.enum(["telegram", "seance", "demo"]), chatId: z.int().nullable(), lang: LangSchema,
  lastAlertAt: z.number().nullable(), lastAlertStage: z.int(), lastAlertId: Id.nullable(),
  lastConfirmed: z.boolean(), resentStage: z.int(), pendingStage: z.int(), lastHangupAt: z.number().nullable(),
});
const Meta = z.object({
  sessionId: Id, stationId: Id.nullable(), nickname: z.string().max(100), mode: z.enum(["live", "demo"]),
  lang: LangSchema, origin: z.string().max(200), createdAt: z.number(), expiresAt: z.number(),
});
const RoomPart = z.object({
  meta: Meta, guardians: z.array(Guardian).max(5), verdict: RoomVerdictSchema.nullable(),
  highestCrossedStage: z.int().min(0).max(5), notified: z.boolean(),
  hangups: z.array(z.object({ id: Id, gid: Id })).max(10),
});
const Transcript = z.array(z.object({ id: Id, t: z.number(), text: z.string().max(500) })).max(50);
type RoomPartValue = Omit<Session, "transcript">;
const split = (s: Session): { room: RoomPartValue; transcript: Session["transcript"] } => {
  const { transcript, ...room } = s;
  return { room, transcript };
};
export async function loadState(kv: KeyValue): Promise<RoomState> {
  const room = await kv.get<unknown>("room");
  if (room === undefined) return null;
  const parsed = RoomPart.safeParse(room);
  const transcript = Transcript.safeParse((await kv.get<unknown>("transcript")) ?? []);
  if (!parsed.success || !transcript.success) {
    console.error("room_state_invalid"); // no content in the log, only the fact
    return null;
  }
  return { ...parsed.data, transcript: transcript.data };
}
/** Writes only the parts that changed. A null `next` writes nothing: `deleteAll` did the work. */
export async function saveState(kv: KeyValue, prev: RoomState, next: RoomState): Promise<void> {
  if (next === null) return;
  const after = split(next);
  const before = prev === null ? null : split(prev);
  if (before === null || JSON.stringify(before.room) !== JSON.stringify(after.room)) await kv.put("room", after.room);
  if (before === null || JSON.stringify(before.transcript) !== JSON.stringify(after.transcript)) await kv.put("transcript", after.transcript);
}
