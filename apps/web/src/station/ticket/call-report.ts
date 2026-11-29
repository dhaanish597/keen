// The toll ticket's facts (calm-accessibility R1.3): the highest stage, how long the call ran, and whether
// the family was alerted or joined and Keen spoke. Numbers and flags only. There is no field that could
// hold what was said, so a transcript cannot reach the ticket by construction.
import type { Stage } from "@keen/engine";
import type { CutInStatus } from "../core/station-state.ts";
export type CallReport = Readonly<{
  maxStage: Stage;
  /** Milliseconds on the station's clock when listening started. */
  startedAt: number;
  /** Null while the call is live. */
  endedAt: number | null;
  /** A guardian was really notified (never "tried to"). */
  alerted: boolean;
  joined: boolean;
  /** The cut-in was spoken on the call. */
  keenSpoke: boolean;
}>;
export type Snapshot = Readonly<{ live: boolean; stage: Stage; cutInSpoken: boolean; notified: boolean; joined: boolean; now: number }>;
type StationFacts = Readonly<{ displayedStage: Stage; cutIn: Readonly<{ status: CutInStatus }>; notified: boolean; joined: boolean }>;
/** The only reader of the station: it takes stage numbers and flags and nothing else. */
export function snapshotOf(phase: "idle" | "listening", station: StationFacts, now: number): Snapshot {
  return {
    live: phase === "listening",
    stage: station.displayedStage,
    cutInSpoken: station.cutIn.status === "spoken" || station.cutIn.status === "shown",
    notified: station.notified,
    joined: station.joined,
    now,
  };
}
const start = (s: Snapshot): CallReport => ({
  maxStage: s.stage, startedAt: s.now, endedAt: null, alerted: s.notified, joined: s.joined, keenSpoke: s.cutInSpoken,
});
const grow = (r: CallReport, s: Snapshot): CallReport => ({
  ...r,
  maxStage: Math.max(r.maxStage, s.stage) as Stage,
  alerted: r.alerted || s.notified,
  joined: r.joined || s.joined,
  keenSpoke: r.keenSpoke || s.cutInSpoken,
});
/** One step: a live call grows the report, the end of listening closes it, a new call starts a new one. */
export function foldReport(prev: CallReport | null, s: Snapshot): CallReport | null {
  if (s.live) return prev === null || prev.endedAt !== null ? start(s) : grow(prev, s);
  if (prev === null || prev.endedAt !== null) return prev;
  return { ...prev, endedAt: Math.max(s.now, prev.startedAt) };
}
/** `m:ss`, or `h:mm:ss` from an hour on. A bad or negative span reads 0:00. */
export function formatLength(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1_000) : 0;
  const h = Math.floor(total / 3_600);
  const m = Math.floor((total % 3_600) / 60);
  const ss = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
