// P30 and P33 with a snapshot from another session (bugfix-stale-station-snapshot, H2): whatever the old
// snapshot says, a new session with another id speaks its cut-in once and fires its keen once.
import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import type { EngineEvent, Stage, Verdict } from "@keen/engine";
import { KeenFlagsSchema } from "../../keen/keen-flags.ts";
import type { PersistSnapshot } from "./persist.ts";
import { INITIAL_STATION, stationStep, type StationEvent } from "./station-step.ts";
const NEW = "newnewnewnewnewn";
const stage = fc.constantFrom<Stage>(0, 1, 2, 3, 4, 5);
const snapshots: fc.Arbitrary<PersistSnapshot> = fc.record({
  sessionId: fc.constantFrom<string | null>(null, "oldoldoldoldoldo", "another-old-id-01"),
  displayedStage: stage,
  cutIn: fc.constantFrom("idle", "waiting", "spoken", "shown"),
  keen: fc.record({ fired: fc.boolean(), closed: fc.boolean() }).map((k) => KeenFlagsSchema.parse(k)),
});
const engineEvents = fc.subarray<EngineEvent["type"]>(["cut_in", "taar", "keen"]).map((types): readonly EngineEvent[] =>
  types.map((type) => ({ type, id: `x-${type}`, at: 0, stage: 5, risk: 90 })),
);
const verdictEvent = fc.record({ stage, events: engineEvents }).map(({ stage: s, events }): StationEvent => ({
  kind: "verdict", events,
  verdict: { stage: s, risk: s * 15, cutIn: s >= 3, keen: s >= 5, explanation: ["none"] as never, signals: [] } satisfies Verdict,
}));
const after: fc.Arbitrary<StationEvent> = fc.oneof(
  { weight: 5, arbitrary: verdictEvent },
  { weight: 2, arbitrary: fc.constant<StationEvent>({ kind: "keen_closed" }) },
  { weight: 2, arbitrary: fc.constant<StationEvent>({ kind: "notified" }) },
  { weight: 2, arbitrary: fc.constant<StationEvent>({ kind: "tick" }) },
  { weight: 2, arbitrary: fc.constant<StationEvent>({ kind: "speech_done" }) },
  { weight: 1, arbitrary: fc.constant<StationEvent>({ kind: "hangup_request", id: "r1" }) },
  { weight: 1, arbitrary: fc.constant<StationEvent>({ kind: "hangup_dismissed" }) },
);
describe("a snapshot from another session", () => {
  test.prop([snapshots, fc.integer({ min: 0, max: 2 }), fc.array(after, { maxLength: 30 }), verdictEvent], { numRuns: 300 })(
    "P30, P33 · live-station R8.1, the-keen R1.1: the new call speaks the cut-in once and fires the keen once",
    (snapshot, guardians, history, last) => {
      const forced: StationEvent = {
        kind: "verdict",
        events: [{ type: "cut_in", id: "x-cut", at: 0, stage: 5, risk: 90 }, { type: "keen", id: "x-keen", at: 0, stage: 5, risk: 90 }],
        verdict: { stage: 5, risk: 90, cutIn: true, keen: true, explanation: ["none"] as never, signals: [] },
      };
      const all: readonly StationEvent[] = [
        { kind: "restore", snapshot }, { kind: "session", sessionId: NEW, guardians }, ...history, last, forced,
        { kind: "tick" }, ...Array.from({ length: 8 }, (): StationEvent => ({ kind: "speech_done" })),
      ];
      let state = INITIAL_STATION;
      let now = 0;
      const jobs: string[] = [];
      for (const event of all) {
        now += event.kind === "tick" ? 100_000 : 10;
        const out = stationStep(state, event, now);
        state = out.state;
        for (const e of out.effects) if (e.kind === "speak") jobs.push(e.job.kind);
      }
      expect(jobs.filter((k) => k === "cut_in")).toHaveLength(1);
      expect(jobs.filter((k) => k === "keen")).toHaveLength(1);
    },
  );
});
