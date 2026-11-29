import { describe, expect, it } from "vitest";
import { ANALYZE_DEBOUNCE_MS, INITIAL_SCHED, MAX_ANALYZE, PAUSE_MS, onRelease, onResult, onTick, type SchedState } from "./scheduler.ts";
const due = (s: SchedState, now: number) => onTick(s, now);
describe("analyze scheduler", () => {
  it("sends 1.2 s after the last release, not before", () => {
    const s1 = onRelease(INITIAL_SCHED, 1_000);
    expect(due(s1, 1_000 + ANALYZE_DEBOUNCE_MS - 1).send).toBe(false);
    const sent = due(s1, 1_000 + ANALYZE_DEBOUNCE_MS);
    expect(sent.send).toBe(true);
    expect(sent.state).toMatchObject({ inFlight: true, sent: 1, due: null });
  });
  it("restarts the wait on every release", () => {
    const s = onRelease(onRelease(INITIAL_SCHED, 1_000), 2_000);
    expect(due(s, 1_000 + ANALYZE_DEBOUNCE_MS).send).toBe(false);
    expect(due(s, 2_000 + ANALYZE_DEBOUNCE_MS).send).toBe(true);
  });
  it("keeps one request in flight and sends the newest window after it returns", () => {
    const flying = due(onRelease(INITIAL_SCHED, 0), ANALYZE_DEBOUNCE_MS).state;
    const again = onRelease(flying, 2_000);
    expect(due(again, 10_000).send).toBe(false);
    const back = onResult(again, "ok", 10_000);
    expect(due(back, 10_000).send).toBe(true);
  });
  it("stops at 40 requests", () => {
    const s: SchedState = { ...INITIAL_SCHED, sent: MAX_ANALYZE, due: 0 };
    expect(due(s, 5_000).send).toBe(false);
    expect(due({ ...s, sent: MAX_ANALYZE - 1 }, 5_000).send).toBe(true);
  });
  it("takes a lower limit for a short run, and the default stays 40", () => {
    const s: SchedState = { ...INITIAL_SCHED, sent: 8, due: 0 };
    expect(onTick(s, 5_000, 8).send).toBe(false);
    expect(onTick({ ...s, sent: 7 }, 5_000, 8).send).toBe(true);
    expect(onTick(s, 5_000).send).toBe(true);
    expect(MAX_ANALYZE).toBe(40);
  });
  it("pauses 60 s after a 429 and then sends what is waiting", () => {
    const flying = due(onRelease(INITIAL_SCHED, 0), ANALYZE_DEBOUNCE_MS).state;
    const limited = onResult(onRelease(flying, 2_000), "rate_limited", 3_000);
    expect(limited.pausedUntil).toBe(3_000 + PAUSE_MS);
    expect(due(limited, 3_000 + PAUSE_MS - 1).send).toBe(false);
    expect(due(limited, 3_000 + PAUSE_MS).send).toBe(true);
  });
  it("stops for the session after a 401", () => {
    const flying = due(onRelease(INITIAL_SCHED, 0), ANALYZE_DEBOUNCE_MS).state;
    const dead = onResult(flying, "unauthorized", 2_000);
    expect(dead.stopped).toBe(true);
    expect(due(onRelease(dead, 3_000), 99_000).send).toBe(false);
  });
  it("carries on after a failure or a degraded answer", () => {
    for (const r of ["failed", "degraded", "ok"] as const) {
      const flying = due(onRelease(INITIAL_SCHED, 0), ANALYZE_DEBOUNCE_MS).state;
      const back = onResult(flying, r, 2_000);
      expect(back).toMatchObject({ inFlight: false, stopped: false, pausedUntil: null });
    }
  });
});
