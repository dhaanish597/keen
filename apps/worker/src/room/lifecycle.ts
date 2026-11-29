// Room lifecycle events: init, guardians added and removed, sockets connecting and leaving.
import type { SeanceMeta, ServerMessage } from "@keen/engine/switchboard";
import { crossing } from "./alerts.ts";
import {
  CLOSE, MAX_GUARDIANS, channelOf, hasSocket, isReachable, seedToGuardian,
  type Effect, type GuardianSeed, type RoomGuardian, type RoomMeta, type Session, type SocketRef, type StepEnv,
} from "./state.ts";
export const toStation = (message: ServerMessage): Effect => ({ kind: "send", to: "station", message });
const toSocket = (id: string, message: ServerMessage): Effect => ({ kind: "send", to: { socket: id }, message });
type PresenceState = "joined" | "left" | "paired" | "unpaired";
/** The station and every guardian with an open socket hear about a change; the message holds no chat ID. */
function presence(session: Session, g: Pick<RoomGuardian, "gid" | "kind">, state: PresenceState, env: StepEnv): Effect[] {
  const message: ServerMessage = { type: "presence", gid: g.gid, channel: channelOf(g.kind), state };
  const guardians = session.guardians.filter((x) => hasSocket(env.sockets, x.gid));
  return [toStation(message), ...guardians.map((x): Effect => ({ kind: "send", to: { gid: x.gid }, message }))];
}
export function newSession(meta: RoomMeta, seeds: readonly GuardianSeed[]): Session {
  const unique = seeds.filter((s, i) => seeds.findIndex((o) => o.gid === s.gid) === i).slice(0, MAX_GUARDIANS);
  return {
    meta, guardians: unique.map(seedToGuardian), verdict: null, highestCrossedStage: -1,
    notified: false, transcript: [], hangups: [],
  };
}
// R10.5: a late join or a mid-call pairing counts as a crossing at the highest stage so far.
function afterCrossing(session: Session, gid: string, effects: readonly Effect[], env: StepEnv): Connected {
  if (session.highestCrossedStage < 0) return { session, effects, guardian: null };
  const out = crossing(session, session.highestCrossedStage, env, gid);
  return { session: out.session, effects: [...effects, ...out.effects], guardian: null };
}
export function addGuardian(session: Session, seed: GuardianSeed, env: StepEnv): { session: Session; effects: readonly Effect[] } {
  if (session.guardians.length >= MAX_GUARDIANS || session.guardians.some((g) => g.gid === seed.gid)) {
    return { session, effects: [] };
  }
  const next = { ...session, guardians: [...session.guardians, seedToGuardian(seed)] };
  const out = afterCrossing(next, seed.gid, presence(next, seed, "paired", env), env);
  return { session: out.session, effects: out.effects };
}
export function removeGuardian(session: Session, gid: string, env: StepEnv): { session: Session; effects: Effect[] } {
  const gone = session.guardians.find((g) => g.gid === gid);
  if (gone === undefined) return { session, effects: [] };
  const next: Session = {
    ...session,
    guardians: session.guardians.filter((g) => g.gid !== gid),
    hangups: session.hangups.filter((h) => h.gid !== gid),
  };
  return { session: next, effects: [{ kind: "close", to: { gid }, code: CLOSE.unpaired }, ...presence(next, gone, "unpaired", env)] };
}
function reachOf(session: Session, env: StepEnv): { gid: string; channel: "telegram" | "seance"; reachable: boolean }[] {
  return session.guardians.map((g) => ({ gid: g.gid, channel: channelOf(g.kind), reachable: isReachable(g, env.sockets) }));
}
function seanceMeta(session: Session, gid: string): SeanceMeta {
  const { nickname, mode, expiresAt } = session.meta;
  return { nickname, mode, gid, expiresAt };
}
function snapshotFor(session: Session, socket: SocketRef, env: StepEnv): ServerMessage {
  const base = { type: "snapshot" as const, verdict: session.verdict, notified: session.notified };
  if (socket.role === "guardian" && socket.gid !== null) {
    const utterances = session.transcript.map((u) => ({ type: "utterance" as const, ...u }));
    return { ...base, utterances, guardians: reachOf(session, env), seance: seanceMeta(session, socket.gid) };
  }
  return { ...base, utterances: [], guardians: reachOf(session, env) };
}
export type Connected = Readonly<{ session: Session; effects: readonly Effect[]; guardian: RoomGuardian | null }>;
export function connectSocket(session: Session, socket: SocketRef, env: StepEnv): Connected {
  const reject = (code: number): Connected => ({ session, guardian: null, effects: [{ kind: "close", to: { socket: socket.id }, code }] });
  if (socket.sessionId !== session.meta.sessionId) return reject(CLOSE.ended);
  const effects: Effect[] = [];
  if (socket.role === "station") {
    for (const old of env.sockets.filter((s) => s.role === "station" && s.id !== socket.id)) {
      effects.push({ kind: "close", to: { socket: old.id }, code: CLOSE.replaced });
    }
    effects.push(toSocket(socket.id, snapshotFor(session, socket, env)));
    return { session, effects, guardian: null };
  }
  const guardian = session.guardians.find((g) => g.gid === socket.gid) ?? null;
  if (guardian === null) return reject(CLOSE.unpaired);
  effects.push(toSocket(socket.id, snapshotFor(session, socket, env)), ...presence(session, guardian, "joined", env));
  return afterCrossing(session, guardian.gid, effects, env);
}
export function disconnectSocket(session: Session, socket: SocketRef, env: StepEnv): Effect[] {
  if (socket.role !== "guardian" || socket.gid === null) return [];
  const guardian = session.guardians.find((g) => g.gid === socket.gid);
  if (guardian === undefined || hasSocket(env.sockets, guardian.gid)) return [];
  return presence(session, guardian, "left", env);
}
/** Ends the session: tell everyone, close every socket, wipe storage (R15.1). */
export function endEffects(reason: "station" | "replaced" | "expired"): Effect[] {
  return [
    { kind: "send", to: "all", message: { type: "session_ended", reason } },
    { kind: "close", to: "all", code: CLOSE.normal },
    { kind: "delete_all" }, // the class deletes the alarm first, then calls storage.deleteAll()
  ];
}
