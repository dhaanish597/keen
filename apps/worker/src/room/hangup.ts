// Hang up now (R13) and the live lookup (R5.3). The room only carries the request to the station;
// nothing here ends, mutes or dials a call.
import { HANGUP_WINDOW_MS, stationOnline, type Effect, type Reply, type RoomGuardian, type Session, type StepEnv } from "./state.ts";
import type { Handled } from "./alerts.ts";
const KEEP_HANGUPS = 10;
const noop = (session: Session): Handled => ({ session, effects: [] });
export type HangupOutcome = Readonly<{ session: Session; effects: readonly Effect[]; result: "sent" | "offline" }>;
/** One request to the station, at most one per guardian per 10 s. */
export function requestHangup(session: Session, g: RoomGuardian, id: string, env: StepEnv): HangupOutcome {
  if (!stationOnline(env.sockets)) return { session, effects: [], result: "offline" };
  if (g.lastHangupAt !== null && env.now - g.lastHangupAt < HANGUP_WINDOW_MS) return { session, effects: [], result: "sent" };
  const guardians = session.guardians.map((x) => (x.gid === g.gid ? { ...x, lastHangupAt: env.now } : x));
  const hangups = [...session.hangups, { id, gid: g.gid }].slice(-KEEP_HANGUPS);
  const effect: Effect = { kind: "send", to: "station", message: { type: "hangup_request", id } };
  return { session: { ...session, guardians, hangups }, effects: [effect], result: "sent" };
}
/** The station answered a hangup request: tell the guardian who asked, with the same reference. */
export function onStationAck(session: Session, ref: string): Handled {
  const request = session.hangups.find((h) => h.id === ref);
  if (request === undefined) return noop(session);
  const effect: Effect = { kind: "send", to: { gid: request.gid }, message: { type: "ack", ref } };
  return { session: { ...session, hangups: session.hangups.filter((h) => h.id !== ref) }, effects: [effect] };
}
export function telegramHangup(
  session: Session, event: Readonly<{ sessionId: string; gid: string; chatId: number }>, env: StepEnv,
): { session: Session; effects: readonly Effect[]; reply: Reply } {
  const reply = (result: "sent" | "offline" | "expired" | "ignored"): Reply => ({ kind: "hangup", result });
  if (event.sessionId !== session.meta.sessionId) return { session, effects: [], reply: reply("expired") };
  const g = session.guardians.find((x) => x.gid === event.gid);
  if (g === undefined || g.kind !== "telegram" || g.chatId !== event.chatId) return { session, effects: [], reply: reply("ignored") };
  const out = requestHangup(session, g, env.newId(), env);
  return { session: out.session, effects: out.effects, reply: reply(out.result) };
}
export function liveFor(session: Session, gid: string, env: StepEnv): Reply {
  const known = session.guardians.some((g) => g.gid === gid);
  const value = known && env.now < session.meta.expiresAt
    ? { sessionId: session.meta.sessionId, expiresAt: session.meta.expiresAt } : null;
  return { kind: "live_for", value };
}
/** Read-only: true only for the current session before it expires. Never changes state (seance-view R3.2). */
export function isLive(session: Session, sessionId: string, env: StepEnv): Reply {
  return { kind: "is_live", value: session.meta.sessionId === sessionId && env.now < session.meta.expiresAt };
}
