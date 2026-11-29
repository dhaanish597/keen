// When to ask /api/analyze (R5.4, R5.6): 1.2 s after the last release, one request at a time, at
// most 40 a session, 60 s off after a 429, off for good after a 401. Pure: time comes in.
export const ANALYZE_DEBOUNCE_MS = 1_200;
export const MAX_ANALYZE = 40;
export const PAUSE_MS = 60_000;
export type SchedState = Readonly<{
  due: number | null;
  inFlight: boolean;
  sent: number;
  pausedUntil: number | null;
  stopped: boolean;
}>;
export type AnalyzeOutcome = "ok" | "degraded" | "rate_limited" | "unauthorized" | "failed";
export const INITIAL_SCHED: SchedState = { due: null, inFlight: false, sent: 0, pausedUntil: null, stopped: false };
export function onRelease(s: SchedState, now: number): SchedState {
  return s.stopped ? s : { ...s, due: now + ANALYZE_DEBOUNCE_MS };
}
/** `max` is a lower limit for a short run (Replay asks at most 8 times); a live station keeps `MAX_ANALYZE`. */
export function onTick(s: SchedState, now: number, max: number = MAX_ANALYZE): Readonly<{ state: SchedState; send: boolean }> {
  const ready =
    !s.stopped && !s.inFlight && s.due !== null && now >= s.due && s.sent < max &&
    (s.pausedUntil === null || now >= s.pausedUntil);
  return ready ? { state: { ...s, due: null, inFlight: true, sent: s.sent + 1 }, send: true } : { state: s, send: false };
}
export function onResult(s: SchedState, outcome: AnalyzeOutcome, now: number): SchedState {
  const next = { ...s, inFlight: false };
  if (outcome === "rate_limited") return { ...next, pausedUntil: now + PAUSE_MS };
  if (outcome === "unauthorized") return { ...next, stopped: true };
  return next;
}
