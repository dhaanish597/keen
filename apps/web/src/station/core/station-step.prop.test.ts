import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import type { EngineEvent, Stage, Verdict } from "@keen/engine";
import type { PersistSnapshot } from "./persist.ts";
import { INITIAL_STATION, stationStep, type StationEffect, type StationEvent, type StationState } from "./station-step.ts";

type Step = Readonly<{ event: StationEvent | "reload"; dt: number }>;
const SID = "abcdefghijklmnop";
const stage = fc.constantFrom<Stage>(0, 1, 2, 3, 4, 5);
const engineEvent = fc.constantFrom<EngineEvent["type"]>("cut_in", "taar", "keen").map(
  (type): EngineEvent => ({ type, id: `${SID}-${type}`, at: 0, stage: 3, risk: 50 }),
);
const verdictEvent = fc.record({ stage, events: fc.array(engineEvent, { maxLength: 3 }) }).map(
  ({ stage: s, events }): StationEvent => ({
    kind: "verdict",
    events,
    verdict: { stage: s, risk: s * 15, cutIn: s >= 3, keen: s >= 5, explanation: ["none"] as never, signals: [] } satisfies Verdict,
  }),
);
const anyEvent: fc.Arbitrary<StationEvent | "reload"> = fc.oneof(
  { weight: 5, arbitrary: verdictEvent },
  { weight: 2, arbitrary: fc.integer({ min: 0, max: 2 }).map((guardians): StationEvent => ({ kind: "session", sessionId: SID, guardians })) },
  { weight: 2, arbitrary: fc.constant<StationEvent>({ kind: "notified" }) },
  { weight: 2, arbitrary: fc.record({ reachable: fc.integer({ min: 0, max: 2 }), joined: fc.boolean() }).map((p): StationEvent => ({ kind: "presence", ...p })) },
  { weight: 1, arbitrary: fc.constant<StationEvent>({ kind: "hangup_request", id: "r1" }) },
  { weight: 1, arbitrary: fc.constant<StationEvent>({ kind: "hangup_dismissed" }) },
  { weight: 1, arbitrary: fc.constant<StationEvent>({ kind: "keen_closed" }) },
  { weight: 3, arbitrary: fc.constant<StationEvent>({ kind: "speech_done" }) },
  { weight: 3, arbitrary: fc.constant<StationEvent>({ kind: "tick" }) },
  { weight: 1, arbitrary: fc.boolean().map((degraded): StationEvent => ({ kind: "analyze", degraded })) },
  { weight: 1, arbitrary: fc.constant("reload" as const) },
);
const histories = fc.array(fc.record({ event: anyEvent, dt: fc.integer({ min: 0, max: 4_000 }) }), { maxLength: 40 });

type Trace = Readonly<{
  stages: readonly number[]; maxVerdict: readonly number[]; speaks: readonly Speak[]; reloadAfterCutIn: boolean;
  /** Cut-ins spoken, and whether a cut_in event came, since the last call began (a foreign session starts one). */
  callCutIns: number; cutInEventInCall: boolean;
  /** Indexes into `stages` where a new call began: the meter may start again there. */
  newCallAt: readonly number[];
}>;
type Speak = Readonly<{ key: string; kind: string; notifiedSince: boolean }>;

/**
 * A reload loses the state and restores the last persisted snapshot, as the station does. A session event with
 * another id than the snapshot's starts a new call (bugfix-stale-station-snapshot): its baseline is fresh. Until a session
 * opens, a restored station is idle and shows stage 0 (task 4): `idleMax` is what it shows, from verdicts that arrive anyway.
 */
function simulate(steps: readonly Step[], drain: boolean): Trace {
  let state: StationState = INITIAL_STATION;
  let snapshot: PersistSnapshot | null = null;
  let now = 0;
  let maxVerdict = 0;
  let notifiedSince = false;
  let sawCutIn = false;
  let reloadAfterCutIn = false;
  let restoredId: string | null | undefined;
  let idle = false;
  let idleMax = 0;
  let callCutIns = 0;
  let cutInEventInCall = false;
  const newCallAt: number[] = [];
  const stages: number[] = [];
  const maxes: number[] = [];
  const speaks: Speak[] = [];
  const feed = (event: StationEvent): void => {
    const out = stationStep(state, event, now);
    state = out.state;
    for (const effect of out.effects as readonly StationEffect[]) {
      if (effect.kind === "persist") snapshot = effect.snapshot;
      if (effect.kind === "speak") speaks.push({ key: effect.job.key, kind: effect.job.kind, notifiedSince });
      if (effect.kind === "speak" && effect.job.kind === "cut_in") callCutIns += 1;
    }
    stages.push(state.displayedStage);
    maxes.push(idle ? idleMax : maxVerdict);
  };
  const all: readonly Step[] = drain
    ? [...steps, { event: { kind: "tick" }, dt: 100_000 }, ...Array.from({ length: 8 }, (): Step => ({ event: { kind: "speech_done" }, dt: 0 }))]
    : steps;
  for (const { event, dt } of all) {
    now += dt;
    if (event === "reload") {
      if (sawCutIn) reloadAfterCutIn = true;
      state = INITIAL_STATION;
      notifiedSince = false;
      restoredId = undefined;
      idle = false;
      idleMax = 0;
      if (snapshot !== null) {
        restoredId = (snapshot as PersistSnapshot).sessionId;
        idle = true;
        newCallAt.push(stages.length); // a reload is not a session: the idle meter starts again at 0
        feed({ kind: "restore", snapshot });
      }
      continue;
    }
    if (event.kind === "verdict") {
      maxVerdict = Math.max(maxVerdict, event.verdict.stage);
      idleMax = Math.max(idleMax, event.verdict.stage);
      if (event.events.some((x) => x.type === "cut_in")) (sawCutIn = true, cutInEventInCall = true);
    }
    if (event.kind === "session") {
      notifiedSince = false;
      if (restoredId !== undefined && restoredId !== event.sessionId) {
        (maxVerdict = 0, sawCutIn = false, reloadAfterCutIn = false, callCutIns = 0, cutInEventInCall = false);
        newCallAt.push(stages.length);
      }
      restoredId = undefined;
      idle = false;
    }
    if (event.kind === "notified") notifiedSince = true;
    feed(event);
  }
  return { stages, maxVerdict: maxes, speaks, reloadAfterCutIn, callCutIns, cutInEventInCall, newCallAt };
}

describe("station properties", () => {
  test.prop([histories], { numRuns: 300 })(
    "P29 · R7.1, R7.2 the displayed stage never goes down and equals the highest verdict stage, across reloads",
    (steps) => {
      const trace = simulate(steps, false);
      trace.stages.forEach((value, i) => {
        if (i > 0 && !trace.newCallAt.includes(i)) expect(value).toBeGreaterThanOrEqual(trace.stages[i - 1] ?? 0);
        expect(value).toBe(trace.maxVerdict[i]);
      });
    },
  );
  test.prop([histories], { numRuns: 300 })(
    "P30 · R8.1, R8.2 the cut-in is spoken at most once, and once if a cut_in event was not lost to a reload",
    (steps) => {
      const trace = simulate(steps, true);
      expect(trace.callCutIns).toBeLessThanOrEqual(1);
      if (trace.cutInEventInCall && !trace.reloadAfterCutIn) expect(trace.callCutIns).toBe(1);
    },
  );
  test.prop([histories], { numRuns: 300 })(
    "P31 · R8.2 cutin.alerted is spoken only after a guardian was notified in this session",
    (steps) => {
      for (const spoken of simulate(steps, true).speaks) {
        if (spoken.key === "cutin.alerted") expect(spoken.notifiedSince).toBe(true);
      }
    },
  );
  test.prop([histories], { numRuns: 200 })("R8 one thing speaks at a time: no speak before the last one is done", (steps) => {
    let state: StationState = INITIAL_STATION;
    let now = 0;
    for (const { event, dt } of steps) {
      if (event === "reload") continue;
      now += dt;
      const before = state.speaking;
      const out = stationStep(state, event, now);
      if (before !== null && event.kind !== "end" && event.kind !== "speech_done") expect(out.effects.some((e) => e.kind === "speak")).toBe(false);
      state = out.state;
    }
  });
});
