import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import type { EngineEvent, Verdict } from "@keen/engine";
import { STATION_CUE_LIMITS, checkSound } from "../audio/envelope.ts";
import type { PersistSnapshot } from "../station/core/persist.ts";
import { keenCardOpen } from "./keen-flags.ts";
import { INITIAL_STATION, stationStep, type StationEvent, type StationState } from "../station/core/station-step.ts";
import { planKeenSequence, type PlanInput } from "./sequence.ts";

const plans: fc.Arbitrary<PlanInput> = fc.record({
  sound: fc.constantFrom("calm", "full", "off"),
  hasFamilyVoice: fc.boolean(),
  hasSecretWord: fc.boolean(),
  lang: fc.constantFrom("en", "hi", "ta"),
  manifest: fc.record({
    en: fc.subarray(["keen.card.ward", "keen.voice.fallback", "keen.card.rite.callback"]),
    hi: fc.subarray(["keen.card.ward"]),
    ta: fc.constant<string[]>([]),
  }),
  voices: fc.constant([]),
  canVibrate: fc.boolean(),
});
describe("planKeenSequence properties", () => {
  test.prop([plans], { numRuns: 200 })("R4 every plan has the family voice or the fallback, a rite and the ward, in order, and valid cues", (input) => {
    const steps = planKeenSequence(input);
    const keys = steps.flatMap((s) => (s.kind === "line" ? [s.item.key] : []));
    expect(keys[0]).toBe(input.hasFamilyVoice ? "family.keen" : "keen.voice.fallback");
    expect(keys[1]).toBe(input.hasSecretWord ? "keen.card.rite.secret" : "keen.card.rite.callback");
    expect(keys[2]).toBe("keen.card.ward");
    for (const s of steps) if (s.kind === "cue") expect(checkSound(s.spec, STATION_CUE_LIMITS)).toEqual([]);
    expect(steps.some((s) => s.kind === "cue" || s.kind === "vibrate")).toBe(input.sound !== "off");
  });
});

// P33, station part: the keen starts at most once per session.
const SID = "abcdefghijklmnop";
type Item = StationEvent | "reload";
const keenEvent: EngineEvent = { type: "keen", id: `${SID}-keen`, at: 0, stage: 5, risk: 90 };
const verdict = (events: readonly EngineEvent[]): StationEvent => ({
  kind: "verdict", events,
  verdict: { stage: 5, risk: 90, cutIn: true, keen: true, explanation: ["none"] as never, signals: [] } satisfies Verdict,
});
const items: fc.Arbitrary<Item> = fc.oneof(
  fc.constant<Item>(verdict([keenEvent])), fc.constant<Item>(verdict([])),
  fc.constant<Item>({ kind: "session", sessionId: SID, guardians: 1 }),
  fc.constant<Item>({ kind: "hangup_request", id: "r1" }), fc.constant<Item>({ kind: "keen_closed" }),
  fc.constant<Item>({ kind: "speech_done" }), fc.constant<Item>({ kind: "tick" }), fc.constant<Item>({ kind: "notified" }),
  fc.constant<Item>("reload"),
);
describe("P33 the keen starts at most once", () => {
  test.prop([fc.array(items, { maxLength: 40 })], { numRuns: 300 })(
    "P33 · R1.1, R1.2 at most one keen job per call, exactly one when no reload follows the first keen event",
    (history) => {
      let state: StationState = INITIAL_STATION;
      let snapshot: PersistSnapshot | null = null;
      let starts = 0;
      let sawKeen = false;
      let reloadedAfterKeen = false;
      // A session with another id than the restored snapshot's is a new call (bugfix-stale-station-snapshot).
      let restoredId: string | null | undefined;
      let carriedCard = false;
      const feed = (event: StationEvent): void => {
        const out = stationStep(state, event, 1_000);
        state = out.state;
        for (const e of out.effects) {
          if (e.kind === "persist") snapshot = e.snapshot;
          if (e.kind === "speak" && e.job.kind === "keen") starts += 1;
        }
      };
      for (const item of [...history, ...Array.from({ length: 6 }, (): Item => ({ kind: "speech_done" }))]) {
        if (item === "reload") {
          if (sawKeen || (carriedCard && keenCardOpen(state.keen))) reloadedAfterKeen = true;
          state = INITIAL_STATION;
          restoredId = undefined;
          if (snapshot !== null) {
            restoredId = (snapshot as PersistSnapshot).sessionId;
            feed({ kind: "restore", snapshot });
          }
          continue;
        }
        if (item.kind === "session") {
          // A card still open on screen came from the old call: a reload after it counts like a reload after a keen.
          if (restoredId !== undefined && restoredId !== item.sessionId) (starts = 0, sawKeen = false, reloadedAfterKeen = false, carriedCard = keenCardOpen(state.keen));
          restoredId = undefined;
        }
        if (item.kind === "verdict" && item.events.length > 0) sawKeen = true;
        feed(item);
      }
      expect(starts).toBeLessThanOrEqual(1);
      // Requirement 1.2: a reload reopens the card without sound, so only histories without one
      // after the keen event must have started it.
      if (sawKeen && !reloadedAfterKeen) expect(starts).toBe(1);
    },
  );
});
