// How each message from the room changes the séance state. Pure; the dispatcher is seance-step.ts.
import type { ExplanationKey, Stage } from "@keen/engine";
import type { RoomVerdict, ServerMessage } from "@keen/engine/switchboard";
import { hangupAck } from "./hangup-gate.ts";
import type { Jack, SeanceEffect, SeanceState, StepOut } from "./seance-state.ts";
import { mergeLines } from "./transcript.ts";
type Msg<T extends ServerMessage["type"]> = Extract<ServerMessage, { type: T }>;
const KEEN: SeanceEffect = { kind: "keen" };
const out = (state: SeanceState, effects: readonly SeanceEffect[] = []): StepOut => ({ state, effects });
const maxStage = (a: Stage, b: Stage): Stage => (a >= b ? a : b);
function withVerdict(s: SeanceState, v: RoomVerdict): StepOut {
  const state: SeanceState = {
    ...s, displayedStage: maxStage(s.displayedStage, v.stage), risk: v.risk,
    explanation: v.explanation as readonly ExplanationKey[], keenRaised: s.keenRaised || v.keen,
  };
  return out(state, v.keen && !s.keenRaised ? [KEEN] : []);
}
function jacksFrom(guardians: Msg<"snapshot">["guardians"], selfGid: string | null): readonly Jack[] {
  return guardians.map((g) => ({
    gid: g.gid, channel: g.channel, joined: g.channel === "seance" && g.reachable, self: g.gid === selfGid,
  }));
}
function onSnapshot(s: SeanceState, m: Msg<"snapshot">, now: number): StepOut {
  const merged = mergeLines(s.lines, m.utterances, s.nextSeq);
  const selfGid = m.seance?.gid ?? s.selfGid;
  const base: SeanceState = {
    ...s, lines: merged.lines, nextSeq: merged.nextSeq, lastUpdateAt: now, selfGid,
    mode: m.seance?.mode ?? s.mode, nickname: m.seance?.nickname ?? s.nickname, expiresAt: m.seance?.expiresAt ?? s.expiresAt,
    jacks: jacksFrom(m.guardians, selfGid),
  };
  return m.verdict === null ? out(base) : withVerdict(base, m.verdict);
}
function onUtterance(s: SeanceState, m: Msg<"utterance">, now: number): StepOut {
  const merged = mergeLines(s.lines, [m], s.nextSeq);
  return out({ ...s, lines: merged.lines, nextSeq: merged.nextSeq, lastUpdateAt: now });
}
function onAlert(s: SeanceState, m: Msg<"alert">, now: number): StepOut {
  const higher = s.taar === null || m.stage > s.taar.stage;
  const taar = higher ? { alertId: m.alertId, stage: m.stage } : s.taar;
  const state: SeanceState = {
    ...s, taar, lastUpdateAt: now, displayedStage: maxStage(s.displayedStage, m.stage),
    keenRaised: s.keenRaised || m.stage === 5,
  };
  return out(state, m.stage === 5 && !s.keenRaised ? [KEEN] : []);
}
function onPresence(s: SeanceState, m: Msg<"presence">): StepOut {
  const others = s.jacks.filter((j) => j.gid !== m.gid);
  if (m.state === "unpaired") return out({ ...s, jacks: others });
  const known = s.jacks.find((j) => j.gid === m.gid);
  const joined = m.state === "joined" ? true : m.state === "left" ? false : known?.joined ?? false;
  const jack: Jack = { gid: m.gid, channel: m.channel, joined: m.channel === "seance" && joined, self: m.gid === s.selfGid };
  return out({ ...s, jacks: known === undefined ? [...s.jacks, jack] : s.jacks.map((j) => (j.gid === m.gid ? jack : j)) });
}
export function endState(s: SeanceState, end: NonNullable<SeanceState["end"]>): StepOut {
  return out({ ...s, end, lines: [], taar: null, jacks: [] }, [{ kind: "clear_token" }]);
}
/** One message from the room. Anything the schema let through but the page has no use for is ignored. */
export function onServer(s: SeanceState, m: ServerMessage, now: number): StepOut {
  switch (m.type) {
    case "snapshot": return onSnapshot(s, m, now);
    case "utterance": return onUtterance(s, m, now);
    case "verdict": return withVerdict({ ...s, lastUpdateAt: now }, m.verdict);
    case "alert": return onAlert(s, m, now);
    case "presence": return onPresence(s, m);
    case "ack": return out({ ...s, hangup: hangupAck(s.hangup, m.ref) });
    case "session_ended": return endState(s, m.reason === "replaced" ? "replaced" : "ended");
    default: return out(s);
  }
}
