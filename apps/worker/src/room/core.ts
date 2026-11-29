// The room reducer. Pure: no I/O, no clock, no randomness. The Durable Object class loads state,
// calls `roomStep`, saves the new state and performs the effects (D23, design).
import { handleMessage } from "./messages.ts";
import {
  addGuardian, connectSocket, disconnectSocket, newSession, removeGuardian,
} from "./lifecycle.ts";
import { CLOSE, type RoomEvent, type RoomState, type Session, type SocketRef, type StepEnv, type StepOut } from "./state.ts";
const none = (state: RoomState): StepOut => ({ state, effects: [] });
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
      return { state: newSession(event.meta, event.guardians), effects: [] };
    case "add_guardian":
      return withSession(state, (s) => { const r = addGuardian(s, event.guardian); return { state: r.session, effects: r.effects }; });
    case "remove_guardian":
      return withSession(state, (s) => { const r = removeGuardian(s, event.gid); return { state: r.session, effects: r.effects }; });
    case "connect":
      return state === null ? rejectSocket(event.socket) : withSession(state, (s) => { const r = connectSocket(s, event.socket, env); return { state: r.session, effects: r.effects }; });
    case "disconnect":
      return withSession(state, (s) => ({ state: s, effects: disconnectSocket(s, event.socket, env) }));
    case "message":
      return state === null ? rejectSocket(event.socket) : withSession(state, (s) => handleMessage(s, event.socket, event.raw, env));
    default:
      return none(state);
  }
}
export function roomStep(state: RoomState, event: RoomEvent, env: StepEnv): StepOut {
  return step(state, event, env);
}
