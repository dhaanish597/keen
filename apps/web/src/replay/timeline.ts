// The Replay timeline as a pure reducer (replay-graveyard 3.1, P42). Times are play-clock ms: wall
// time with pauses and blocks taken out. Turn i starts `(t_i - t_(i-1)) / speed` after turn i-1
// started, or 300 ms after turn i-1 finished showing, whichever is later. The clock keeps running
// while a turn speaks, so the next gap can overlap the caller's speech.
import { TURN_GAP_MS, type Speed } from "@keen/engine";

export type TimelineState = Readonly<{
  turns: readonly Readonly<{ t: number }>[];
  /** Index of the next turn to emit. */
  next: number;
  playing: boolean;
  speed: Speed;
  clock: number;
  lastWall: number | null;
  /** The station is speaking, or its hang-up prompt or keen card is open. */
  blocked: boolean;
  /** A turn has been emitted and has not reported `turn_done`. */
  speaking: boolean;
  prevStart: number | null;
  prevEnd: number | null;
  ended: boolean;
}>;

export type TimelineEvent =
  | Readonly<{ kind: "play" | "pause" | "end" | "tick" | "turn_done"; wall: number }>
  | Readonly<{ kind: "speed"; speed: Speed }>
  | Readonly<{ kind: "block"; on: boolean; wall: number }>;

export type TimelineOut = Readonly<{ state: TimelineState; emit: number | null }>;

export function initialTimeline(turns: readonly Readonly<{ t: number }>[]): TimelineState {
  return {
    turns, next: 0, playing: false, speed: 1, clock: 0, lastWall: null, blocked: false, speaking: false,
    prevStart: null, prevEnd: null, ended: false,
  };
}

/** The play clock at which the next turn may start, or null when none is left or one is speaking. */
export function dueAt(s: TimelineState): number | null {
  const turn = s.turns[s.next];
  if (turn === undefined || s.speaking) return null;
  const previous = s.turns[s.next - 1];
  if (previous === undefined || s.prevStart === null || s.prevEnd === null) return 0;
  return Math.max(s.prevStart + ((turn.t - previous.t) * 1000) / s.speed, s.prevEnd + TURN_GAP_MS);
}

const running = (s: TimelineState): boolean => s.playing && !s.blocked && !s.ended;

/** Moves the clock to `wall` if the state before the event was running. */
function advance(s: TimelineState, wall: number | null): TimelineState {
  if (wall === null) return s;
  const delta = s.lastWall === null ? 0 : Math.max(0, wall - s.lastWall);
  return { ...s, clock: running(s) ? s.clock + delta : s.clock, lastWall: Math.max(wall, s.lastWall ?? wall) };
}

function turnDone(s: TimelineState): TimelineState {
  if (!s.speaking) return s;
  const last = s.next >= s.turns.length;
  return { ...s, speaking: false, prevEnd: s.clock, ended: s.ended || last, playing: s.playing && !last };
}

function apply(s: TimelineState, e: TimelineEvent): TimelineState {
  switch (e.kind) {
    case "play": return s.ended ? s : { ...s, playing: true };
    case "pause": return { ...s, playing: false };
    case "end": return { ...s, ended: true, playing: false };
    case "speed": return { ...s, speed: e.speed };
    case "block": return { ...s, blocked: e.on };
    case "turn_done": return turnDone(s);
    case "tick": return s;
  }
}

/** One event in; the new state and, when a turn starts now, its index. */
export function timelineStep(state: TimelineState, event: TimelineEvent): TimelineOut {
  const next = apply(advance(state, "wall" in event ? event.wall : null), event);
  const due = dueAt(next);
  if (!running(next) || next.speaking || due === null || next.clock < due) return { state: next, emit: null };
  return {
    state: { ...next, speaking: true, next: next.next + 1, prevStart: next.clock, prevEnd: null },
    emit: next.next,
  };
}
