// bugfix-stale-station-snapshot (follow-up, task 4): an idle station whose snapshot has no live session shows stage 0.
// Only an open keen card stays on screen, and only the card. P29 (the meter never goes down within a session) is about a
// session; a reload opens no session, so nothing here lowers a meter that a call raised.
import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import type { Stage } from "@keen/engine";
import { KeenFlagsSchema, keenCardOpen } from "../../keen/keen-flags.ts";
import type { PersistSnapshot } from "./persist.ts";
import { INITIAL_STATION, stationStep, type StationEffect, type StationEvent, type StationState } from "./station-step.ts";
const OLD = "oldoldoldoldoldo";
const stage = fc.constantFrom<Stage>(0, 1, 2, 3, 4, 5);
const snapshots: fc.Arbitrary<PersistSnapshot> = fc.record({
  sessionId: fc.constantFrom<string | null>(null, OLD),
  displayedStage: stage,
  cutIn: fc.constantFrom("idle", "waiting", "spoken", "shown"),
  keen: fc.record({ fired: fc.boolean(), closed: fc.boolean() }).map((k) => KeenFlagsSchema.parse(k)),
});
const idleEvents: fc.Arbitrary<StationEvent> = fc.oneof(
  fc.constant<StationEvent>({ kind: "tick" }),
  fc.constant<StationEvent>({ kind: "speech_done" }),
  fc.constant<StationEvent>({ kind: "analyze", degraded: true }),
  fc.constant<StationEvent>({ kind: "presence", reachable: 1, joined: false }),
  fc.constant<StationEvent>({ kind: "speech_network", down: true }),
);
function run(events: readonly StationEvent[]): { state: StationState; effects: readonly StationEffect[] } {
  let state = INITIAL_STATION;
  const effects: StationEffect[] = [];
  events.forEach((event, i) => {
    const out = stationStep(state, event, i * 10);
    state = out.state;
    effects.push(...out.effects);
  });
  return { state, effects };
}
const restore = (snapshot: PersistSnapshot): StationEvent => ({ kind: "restore", snapshot });
describe("an idle station with a restored snapshot (bugfix-stale-station-snapshot, task 4)", () => {
  const spent: PersistSnapshot = { sessionId: OLD, displayedStage: 5, cutIn: "spoken", keen: { fired: true, closed: true } };
  it("shows stage 0 and risk 0 until a session opens, whatever the snapshot said", () => {
    const { state } = run([restore(spent)]);
    expect(state.displayedStage).toBe(0);
    expect(state.risk).toBe(0);
  });
  it("keeps only the open keen card: the card is open, the meter is still 0", () => {
    const { state } = run([restore({ ...spent, keen: { fired: true, closed: false } })]);
    expect(keenCardOpen(state.keen)).toBe(true);
    expect(state.displayedStage).toBe(0);
  });
  it("still keeps the spent flags, so a restored cut-in or keen never speaks again for the same session", () => {
    const { state } = run([restore(spent)]);
    expect(state.cutIn.status).toBe("spoken");
    expect(state.keen).toEqual({ fired: true, closed: true });
  });
  it("gives the stage back when a session with the same id opens, as before", () => {
    const { state } = run([restore(spent), { kind: "session", sessionId: OLD, guardians: 0 }]);
    expect(state.displayedStage).toBe(5);
  });
  it("starts at 0 for another session id, and carries no stage into a later verdict", () => {
    const { state } = run([restore(spent), { kind: "session", sessionId: "new", guardians: 0 }]);
    expect(state.displayedStage).toBe(0);
    expect(state).toMatchObject({ restored: false });
  });
  test.prop([snapshots, fc.array(idleEvents, { maxLength: 6 })], { numRuns: 200 })(
    "P29b · for any snapshot and any events that open no session, the meter shows 0 and no job speaks, and the keen card shows only if it was open",
    (snapshot, events) => {
      const { state, effects } = run([restore(snapshot), ...events]);
      expect(state.displayedStage).toBe(0);
      expect(keenCardOpen(state.keen)).toBe(keenCardOpen(snapshot.keen));
      expect(effects.filter((e) => e.kind === "speak")).toEqual([]);
    },
  );
});
