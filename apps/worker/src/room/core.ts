// The room reducer. Pure: no I/O, no clock, no randomness. The Durable Object class loads state,
// calls `roomStep`, saves the new state and performs the effects (D23, design).
import { confirm, nextAlarmAt, windowEnd } from "./alerts.ts";
import { addGuardian, connectSocket, disconnectSocket, endEffects, newSession, removeGuardian } from "./lifecycle.ts";
import { isLive, liveFor, telegramHangup } from "./hangup.ts";
import { handleMessage } from "./messages.ts";
import {
  CLOSE, type Effect, type RoomEvent, type RoomState, type Session, type SocketRef, type StepEnv, type StepOut,
} from "./state.ts";
const none = (state: RoomState): StepOut => ({ state, effects: [] });
const out = (s: Session, effects: readonly Effect[]): StepOut => ({ state: s, effects });
function withSession(state: RoomState, run: (s: Session) => StepOut): StepOut {
  return state === null ? none(null) : run(state);
}
// R15.2: a room with no session rejects every connection and message.
function rejectSocket(socket: SocketRef): StepOut {
  return { state: null, effects: [{ kind: "close", to: { socket: socket.id }, code: CLOSE.ended }] };
}
function step(state: RoomState, event: RoomEvent, env: StepEnv): StepOut {
  switch (event.kind) {
    case "init":
      return out(newSession(event.meta, event.guardians), state === null && env.wipePending !== true ? [] : endEffects("replaced"));
    case "add_guardian":
      return withSession(state, (s) => { const r = addGuardian(s, event.guardian, env); return out(r.session, r.effects); });
    case "remove_guardian":
      return withSession(state, (s) => { const r = removeGuardian(s, event.gid, env); return out(r.session, r.effects); });
    case "connect":
      return state === null ? rejectSocket(event.socket) : withSession(state, (s) => { const r = connectSocket(s, event.socket, env); return out(r.session, r.effects); });
    case "disconnect":
      return withSession(state, (s) => out(s, disconnectSocket(s, event.socket, env)));
    case "message":
      return state === null ? rejectSocket(event.socket) : handleMessage(state, event.socket, event.raw, env);
    case "telegram_result":
      return withSession(state, (s) => resultOf(s, event, env));
    case "telegram_hangup":
      return state === null ? { state, effects: [], reply: { kind: "hangup", result: "expired" } }
        : (({ session, effects, reply }) => ({ state: session, effects, reply }))(telegramHangup(state, event, env));
    case "live_for":
      return { state, effects: [], reply: state === null ? { kind: "live_for", value: null } : liveFor(state, event.gid, env) };
    case "is_live":
      return { state, effects: [], reply: state === null ? { kind: "is_live", value: false } : isLive(state, event.sessionId, env) };
    case "end": // the station was deleted from outside: same effects as its own end_session (privacy L10)
      return withSession(state, () => ({ state: null, effects: endEffects("station") }));
    case "alarm":
      if (env.wipePending === true) return { state: null, effects: [{ kind: "delete_all" }] };
      return withSession(state, (s) => (env.now >= s.meta.expiresAt ? { state: null, effects: endEffects("expired") }
        : (({ session, effects }) => out(session, effects))(windowEnd(s, env))));
    default:
      return none(state);
  }
}
function resultOf(s: Session, event: Extract<RoomEvent, { kind: "telegram_result" }>, env: StepEnv): StepOut {
  if (!event.ok) return none(s);
  const r = confirm(s, event.gid, event.alertId, "telegram", env);
  return out(r.session, r.effects);
}
// Socket effects go before Telegram requests (R10.6); the alarm follows the next due time.
function finish(prev: RoomState, next: StepOut, event: RoomEvent): StepOut {
  const telegram = next.effects.filter((e) => e.kind === "telegram_taar");
  const rest = next.effects.filter((e) => e.kind !== "telegram_taar");
  const alarm = alarmEffect(prev, next.state, event);
  return { ...next, effects: [...rest, ...(alarm ? [alarm] : []), ...telegram] };
}
function alarmEffect(prev: RoomState, next: RoomState, event: RoomEvent): Effect | null {
  if (next === null) return null;
  const fresh = prev === null || prev.meta.sessionId !== next.meta.sessionId;
  const at = nextAlarmAt(next);
  // The alarm that just fired is spent. A session that is still live needs the next one, or the expiry wipe never runs (L3).
  const spent = event.kind === "alarm";
  return fresh || spent || nextAlarmAt(prev as Session) !== at ? { kind: "set_alarm", at } : null;
}
export function roomStep(state: RoomState, event: RoomEvent, env: StepEnv): StepOut {
  return finish(state, step(state, event, env), event);
}
