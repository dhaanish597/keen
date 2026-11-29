// Incoming socket messages: rate limits, parsing, the role table and each message's effect.
import { redactWindow } from "@keen/engine";
import type { ClientMessage, ServerMessage } from "@keen/engine/switchboard";
import { TRANSCRIPT_MAX } from "@keen/engine/switchboard";
import { confirm, onAlertMessage } from "./alerts.ts";
import { onStationAck, requestHangup } from "./hangup.ts";
import { endEffects } from "./lifecycle.ts";
import { parseClientMessage } from "./roles.ts";
import {
  CLOSE, MAX_INVALID, MAX_PER_MINUTE, hasSocket,
  type Effect, type Session, type SocketRef, type SocketStats, type StepEnv, type StepOut,
} from "./state.ts";
const WINDOW_MS = 60_000;
export function bumpStats(stats: SocketStats, now: number, valid: boolean): SocketStats {
  const fresh = now - stats.windowStart >= WINDOW_MS;
  return {
    invalid: stats.invalid + (valid ? 0 : 1),
    windowStart: fresh ? now : stats.windowStart,
    count: fresh ? 1 : stats.count + 1,
  };
}
const reply = (socket: SocketRef, message: ServerMessage): Effect => ({ kind: "send", to: { socket: socket.id }, message });
const closeSocket = (socket: SocketRef, code: number): Effect => ({ kind: "close", to: { socket: socket.id }, code });
import type { Handled } from "./alerts.ts";
/** Sends to every guardian that has an open socket. Telegram-only guardians get nothing here. */
export function toOpenGuardians(session: Session, env: StepEnv, message: ServerMessage): Effect[] {
  return session.guardians.filter((g) => hasSocket(env.sockets, g.gid)).map((g) => ({ kind: "send", to: { gid: g.gid }, message }));
}
const TAIL = 5; // lines of stored transcript that a new line is redacted against, as /api/analyze does (M4)
/** Redacts the new text together with the transcript tail, so a number split across lines is caught. */
function onUtterance(session: Session, m: Extract<ClientMessage, { type: "utterance" }>, env: StepEnv): Handled {
  const tail = session.transcript.slice(-TAIL);
  const redacted = redactWindow([...tail.map((u) => u.text), m.text]);
  const text = (redacted.at(-1) ?? "").slice(0, 500);
  const fixed = tail.map((u, i) => ({ ...u, text: redacted[i] ?? u.text })); // earlier halves of a number completed now
  const head = session.transcript.slice(0, session.transcript.length - tail.length);
  const transcript = [...head, ...fixed, { id: m.id, t: m.t, text }].slice(-TRANSCRIPT_MAX);
  return { session: { ...session, transcript }, effects: toOpenGuardians(session, env, { type: "utterance", id: m.id, t: m.t, text }) };
}
function onVerdict(session: Session, m: Extract<ClientMessage, { type: "verdict" }>, env: StepEnv): Handled {
  const message: ServerMessage = { type: "verdict", id: m.id, at: env.now, verdict: m.verdict };
  return { session: { ...session, verdict: m.verdict }, effects: toOpenGuardians(session, env, message) };
}
function onGuardianHangup(session: Session, socket: SocketRef, id: string, env: StepEnv): Handled {
  const g = session.guardians.find((x) => x.gid === socket.gid);
  if (g === undefined) return { session, effects: [] };
  const out = requestHangup(session, g, id, env);
  return { session: out.session, effects: out.effects };
}
function dispatch(session: Session, socket: SocketRef, message: ClientMessage, env: StepEnv): Handled {
  switch (message.type) {
    case "utterance": return onUtterance(session, message, env);
    case "verdict": return onVerdict(session, message, env);
    case "alert": return onAlertMessage(session, message, env);
    case "ack": return socket.role === "station" ? onStationAck(session, message.ref) : confirm(session, socket.gid ?? "", message.ref, "seance", env);
    case "hangup_request": return onGuardianHangup(session, socket, message.id, env);
    default: return { session, effects: [] };
  }
}
export function handleMessage(session: Session, socket: SocketRef, raw: string, env: StepEnv): StepOut {
  if (socket.sessionId !== session.meta.sessionId) return { state: session, effects: [closeSocket(socket, CLOSE.ended)] };
  if (socket.role === "guardian" && !session.guardians.some((g) => g.gid === socket.gid)) {
    return { state: session, effects: [closeSocket(socket, CLOSE.unpaired)] };
  }
  const parsed = parseClientMessage(raw, socket.role);
  const stats = bumpStats(socket.stats, env.now, parsed.ok);
  const statsEffect: Effect = { kind: "socket_stats", socket: socket.id, stats };
  if (stats.count > MAX_PER_MINUTE || stats.invalid >= MAX_INVALID) {
    const effects = parsed.ok ? [] : [reply(socket, { type: "error", code: parsed.code })];
    return { state: session, effects: [statsEffect, ...effects, closeSocket(socket, CLOSE.policy)] };
  }
  if (!parsed.ok) return { state: session, effects: [statsEffect, reply(socket, { type: "error", code: parsed.code })] };
  if (parsed.message.type === "end_session") return { state: null, effects: [statsEffect, ...endEffects("station")] };
  const handled = dispatch(session, socket, parsed.message, env);
  return { state: handled.session, effects: [statsEffect, ...handled.effects] };
}
