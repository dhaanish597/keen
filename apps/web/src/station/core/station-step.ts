// The station's rules as one pure reducer (live-station design, decision 1). Events in, new state
// and effects out; the caller performs the effects. Properties P29 to P31 and P33 are checked here.
import { NO_KEEN, keenCardOpen } from "../../keen/keen-flags.ts";
import { NOTIFY_WAIT_MS, chooseCutInLine } from "../../switchboard/cut-in-line.ts";
import {
  INITIAL_STATION, sameSnapshot, toSnapshot,
  type LineSource, type SpeechJob, type StationEffect, type StationEvent, type StationOut, type StationState,
} from "./station-state.ts";
export { INITIAL_STATION };
export type { LineSource, SpeechJob, StationEffect, StationEvent, StationOut, StationState };
type Next = Readonly<{ state: StationState; effects?: readonly StationEffect[] }>;
const queueJob = (s: StationState, job: SpeechJob): StationState => ({ ...s, queue: [...s.queue, job] });
const speakCutIn = (s: StationState): StationState =>
  queueJob({ ...s, cutIn: { status: "spoken", waitUntil: null, line: null } }, { kind: "cut_in", key: "" });
const keenIsOpen = (s: StationState): boolean => keenCardOpen(s.keen);

function onCutInEvent(s: StationState, now: number): StationState {
  if (s.cutIn.status !== "idle") return s;
  if (s.reachable > 0 && !s.notified) return { ...s, cutIn: { status: "waiting", waitUntil: now + NOTIFY_WAIT_MS, line: null } };
  return speakCutIn(s);
}
function onKeenEvent(s: StationState): StationState {
  if (s.keen.fired && !s.carriedCard) return s;
  // A card carried over from a reload becomes this call's keen: it is spoken once, and shown already.
  return queueJob({ ...s, carriedCard: false, keen: { fired: true, closed: false } }, { kind: "keen", key: "keen" });
}
function onVerdict(s: StationState, e: Extract<StationEvent, { kind: "verdict" }>, now: number): Next {
  const stage = Math.max(s.displayedStage, e.verdict.stage) as StationState["displayedStage"];
  let next: StationState = { ...s, displayedStage: stage, risk: Math.max(s.risk, e.verdict.risk) };
  for (const event of e.events) {
    if (event.type === "cut_in") next = onCutInEvent(next, now);
    else if (event.type === "keen") next = onKeenEvent(next);
  }
  return { state: next };
}
function onNotified(s: StationState): Next {
  if (s.notified) return { state: s };
  const state = { ...s, notified: true };
  if (s.cutIn.status === "waiting") return { state: speakCutIn(state) };
  if (s.cutIn.status === "text" && s.cutIn.line === "cutin.listening") {
    return { state, effects: [{ kind: "announce", key: "station.family.alerted" }] };
  }
  if (s.cutIn.status === "spoken" && s.cutIn.line === "cutin.listening") {
    return { state: { ...state, cutIn: { ...s.cutIn, status: "shown" } }, effects: [{ kind: "announce", key: "station.family.alerted" }] };
  }
  return { state };
}
function onPresence(s: StationState, e: Extract<StationEvent, { kind: "presence" }>): Next {
  const state = { ...s, reachable: e.reachable };
  if (!e.joined) return { state };
  return {
    state: queueJob({ ...state, joined: true }, { kind: "tone", key: "intrusion" }),
    effects: [{ kind: "announce", key: "station.family.joined" }],
  };
}
function onHangup(s: StationState, id: string): Next {
  const ack: StationEffect = { kind: "send_ack", ref: id };
  const job: SpeechJob = { kind: "hangup", key: "hangup.prompt.title" };
  if (keenIsOpen(s)) return s.keenHangup ? { state: s, effects: [ack] } : { state: queueJob({ ...s, keenHangup: true }, job), effects: [ack] };
  if (s.hangupPrompt) return { state: s, effects: [ack] };
  return { state: queueJob({ ...s, hangupPrompt: true }, job), effects: [ack] };
}
function onRestore(s: StationState, snapshot: Extract<StationEvent, { kind: "restore" }>["snapshot"]): Next {
  // The meter stays at 0: nothing is live yet. The snapshot's stage waits in `carriedStage` for its own session.
  // A line owed at the reload is not spoken later: a restored status other than idle never speaks.
  const status = snapshot.cutIn === "waiting" ? "spoken" : snapshot.cutIn;
  return {
    state: { ...s, sessionId: snapshot.sessionId, restored: true, carriedStage: snapshot.displayedStage, cutIn: { status, waitUntil: null, line: null }, keen: snapshot.keen },
  };
}
/**
 * A session opens. A restored snapshot counts only for the session it was saved in (live-station design,
 * decision 3). For any other session the meter and the one-shot lines start fresh, and only an open keen
 * card stays on screen, until it is held closed (bugfix-stale-station-snapshot).
 */
function onSession(s: StationState, e: Extract<StationEvent, { kind: "session" }>): Next {
  const base = { ...s, sessionId: e.sessionId, reachable: e.guardians, notified: false, joined: false, restored: false, carriedStage: 0 as const };
  if (!s.restored) return { state: base };
  if (e.sessionId !== null && s.sessionId === e.sessionId) {
    return { state: { ...base, displayedStage: Math.max(s.displayedStage, s.carriedStage) as StationState["displayedStage"] } };
  }
  const carried = keenCardOpen(s.keen);
  const fresh = { status: "idle", waitUntil: null, line: null } as const;
  return { state: { ...base, displayedStage: 0, risk: 0, cutIn: fresh, keen: carried ? s.keen : NO_KEEN, carriedCard: carried } };
}
function onKeenClosed(s: StationState): Next {
  if (!s.keen.fired) return { state: s };
  // A carried card belongs to no call of this session: closing it spends nothing.
  return { state: { ...s, keenHangup: false, carriedCard: false, keen: s.carriedCard ? NO_KEEN : { fired: true, closed: true } } };
}
function onTick(s: StationState, now: number): Next {
  const due = s.cutIn.status === "waiting" && s.cutIn.waitUntil !== null && now >= s.cutIn.waitUntil;
  return { state: due ? speakCutIn(s) : s };
}
/** A cut-in that resolved to text was shown, not spoken: the screen must not say Keen spoke. */
function onSpeechDone(s: StationState, source: LineSource | undefined): StationState {
  if (s.speaking === null) return s;
  const shownOnly = source === "text" && s.speaking.kind === "cut_in" && (s.cutIn.status === "spoken" || s.cutIn.status === "shown");
  return { ...s, speaking: null, ...(shownOnly ? { cutIn: { ...s.cutIn, status: "text" as const } } : {}) };
}
function reduce(s: StationState, e: StationEvent, now: number): Next {
  switch (e.kind) {
    case "session": return onSession(s, e);
    case "restore": return onRestore(s, e.snapshot);
    case "verdict": return onVerdict(s, e, now);
    case "notified": return onNotified(s);
    case "presence": return onPresence(s, e);
    case "hangup_request": return onHangup(s, e.id);
    case "hangup_dismissed": return { state: { ...s, hangupPrompt: false } };
    case "keen_closed": return onKeenClosed(s);
    case "speech_done": return { state: onSpeechDone(s, e.source) };
    case "tick": return onTick(s, now);
    case "analyze": return { state: { ...s, degraded: e.degraded } };
    case "speech_network": return { state: { ...s, offlineSpeech: e.down } };
    case "end": return { state: INITIAL_STATION, effects: [{ kind: "clear_persist" }] };
  }
}
/** Starts the next queued job when nothing speaks; resumes recognition when the queue empties. */
function pump(s: StationState): StationOut {
  if (s.speaking !== null) return { state: s, effects: [] };
  const [head, ...rest] = s.queue;
  if (head === undefined) {
    return s.paused ? { state: { ...s, paused: false }, effects: [{ kind: "resume_recognition" }] } : { state: s, effects: [] };
  }
  const job = head.kind === "cut_in" ? { ...head, key: chooseCutInLine(s.notified) } : head;
  const line = job.kind === "cut_in" ? chooseCutInLine(s.notified) : s.cutIn.line;
  const pauses = job.kind !== "tone";
  const effects: StationEffect[] = [...(pauses && !s.paused ? [{ kind: "pause_recognition" } as const] : []), { kind: "speak", job }];
  const state = { ...s, queue: rest, speaking: job, paused: s.paused || pauses, cutIn: { ...s.cutIn, line } };
  return { state, effects };
}
export function stationStep(s: StationState, e: StationEvent, now: number): StationOut {
  const next = reduce(s, e, now);
  if (e.kind === "end") return { state: next.state, effects: next.effects ?? [] };
  const pumped = pump(next.state);
  const persist = sameSnapshot(toSnapshot(s), toSnapshot(pumped.state))
    ? []
    : [{ kind: "persist", snapshot: toSnapshot(pumped.state) } as const];
  return { state: pumped.state, effects: [...(next.effects ?? []), ...pumped.effects, ...persist] };
}
