// bugfix-stale-station-snapshot (H2): a restored snapshot belongs to the session it was saved in.
import { describe, expect, it } from "vitest";
import type { EngineEvent, Verdict } from "@keen/engine";
import type { PersistSnapshot } from "./persist.ts";
import { INITIAL_STATION, stationStep, type StationEffect, type StationEvent, type StationState } from "./station-step.ts";
const OLD = "oldoldoldoldoldo";
const NEW = "newnewnewnewnewn";
const ev = (type: EngineEvent["type"]): EngineEvent => ({ type, id: `s-${type}`, at: 0, stage: 5, risk: 90 });
const verdict = (stage: Verdict["stage"], events: readonly EngineEvent[]): StationEvent => ({
  kind: "verdict", events,
  verdict: { stage, risk: stage * 15, cutIn: stage >= 3, keen: stage >= 5, explanation: ["none"] as never, signals: [] } satisfies Verdict,
});
const snapshot = (over: Partial<PersistSnapshot> = {}): PersistSnapshot => ({
  sessionId: OLD, displayedStage: 5, cutIn: "spoken", keen: { fired: true, closed: true }, ...over,
});
function run(events: readonly StationEvent[], start: StationState = INITIAL_STATION) {
  let state = start;
  const effects: StationEffect[] = [];
  // The speech queue plays one job at a time: let each finish so that every job shows up.
  const drain: readonly StationEvent[] = Array.from({ length: 6 }, (): StationEvent => ({ kind: "speech_done" }));
  [...events, ...drain].forEach((event, i) => {
    const out = stationStep(state, event, i * 10);
    state = out.state;
    effects.push(...out.effects);
  });
  return { state, spoken: effects.flatMap((e) => (e.kind === "speak" ? [e.job.kind] : [])) };
}
const session = (id: string | null): StationEvent => ({ kind: "session", sessionId: id, guardians: 0 });
const restore = (s: PersistSnapshot): StationEvent => ({ kind: "restore", snapshot: s });
describe("a restored snapshot and a new session (H2)", () => {
  it("drops a spent cut-in and keen when the new session has another id, so the new call gets both", () => {
    const { state, spoken } = run([restore(snapshot()), session(NEW), verdict(5, [ev("cut_in"), ev("keen")])]);
    expect(spoken.filter((k) => k === "cut_in")).toHaveLength(1);
    expect(spoken.filter((k) => k === "keen")).toHaveLength(1);
    expect(state.keen).toEqual({ fired: true, closed: false });
  });
  it("starts the meter at 0 for another session id", () => {
    expect(run([restore(snapshot()), session(NEW)]).state.displayedStage).toBe(0);
  });
  it("treats a local-only call (no session id) as another session too", () => {
    const { spoken } = run([restore(snapshot({ sessionId: null })), session(null), verdict(5, [ev("cut_in"), ev("keen")])]);
    expect(spoken).toContain("cut_in");
    expect(spoken).toContain("keen");
  });
  it("keeps every flag when the id is the same session", () => {
    const { state, spoken } = run([restore(snapshot()), session(OLD), verdict(5, [ev("cut_in"), ev("keen")])]);
    expect(spoken).toEqual([]);
    expect(state.displayedStage).toBe(5);
    expect(state.keen).toEqual({ fired: true, closed: true });
  });
  it("keeps an open card on screen across a foreign session until it is held closed, then the card is spent for no call", () => {
    const open = snapshot({ keen: { fired: true, closed: false } });
    const afterSession = run([restore(open), session(NEW)]).state;
    expect(afterSession.keen).toEqual({ fired: true, closed: false });
    expect(afterSession.displayedStage).toBe(0);
    const closed = run([{ kind: "keen_closed" }], afterSession).state;
    expect(closed.keen).toEqual({ fired: false, closed: false });
  });
  it("makes the open card this call's keen when the new call reaches the keen, and speaks it once", () => {
    const open = snapshot({ keen: { fired: true, closed: false } });
    const { state, spoken } = run([restore(open), session(NEW), verdict(5, [ev("keen"), ev("keen")])]);
    expect(spoken.filter((k) => k === "keen")).toHaveLength(1);
    const closed = run([{ kind: "keen_closed" }, verdict(5, [ev("keen")])], state);
    expect(closed.state.keen).toEqual({ fired: true, closed: true });
    expect(closed.spoken).toEqual([]);
  });
  it("persists a snapshot of the new session after the first change", () => {
    const out = stationStep(run([restore(snapshot()), session(NEW)]).state, verdict(1, []), 99);
    expect(out.effects.find((e) => e.kind === "persist")).toMatchObject({ snapshot: { sessionId: NEW, displayedStage: 1 } });
  });
});
