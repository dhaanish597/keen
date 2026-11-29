// P53 · R6.2: one announcement per change. A field that changes to a value with text gives one key;
// an unchanged state gives none; the first state gives none. A field that changes to "nothing"
// (family alert cleared, degraded off, no result) has nothing to say, so it gives no key.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { announcementsFor, type AnnounceState } from "./announce.ts";
const state: fc.Arbitrary<AnnounceState> = fc.record({
  stage: fc.constantFrom(0, 1, 2, 3, 4, 5),
  cutIn: fc.constantFrom("", "cutin.line", "cutin.alerted"),
  familyAlerted: fc.boolean(),
  familyJoined: fc.integer({ min: 0, max: 3 }),
  degraded: fc.boolean(),
  connection: fc.constantFrom("online", "offline", "reconnecting"),
  progress: fc.constantFrom(null, "replay.progress.a", "replay.progress.b"),
  result: fc.constantFrom(null, "graveyard.result.a", "graveyard.result.b"),
}) as fc.Arbitrary<AnnounceState>;
const FIELDS = ["stage", "cutIn", "familyAlerted", "familyJoined", "degraded", "connection", "progress", "result"] as const;
/** The fields that changed and now say something. */
function speaking(prev: AnnounceState, next: AnnounceState): number {
  return FIELDS.filter((f) => {
    if (prev[f] === next[f]) return false;
    switch (f) {
      case "stage": return next.stage > 0;
      case "cutIn": return next.cutIn !== "";
      case "familyAlerted": return next.familyAlerted;
      case "familyJoined": return next.familyJoined > prev.familyJoined;
      case "degraded": return next.degraded;
      case "connection": return next.connection !== "online";
      case "progress": return next.progress !== null;
      case "result": return next.result !== null;
    }
  }).length;
}
describe("P53 · R6.2 announcementsFor", () => {
  it("gives none for the first state and none for an unchanged state", () => {
    fc.assert(
      fc.property(state, (s) => {
        expect(announcementsFor(null, s)).toEqual([]);
        expect(announcementsFor(s, { ...s })).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });
  it("gives exactly one key for each changed field that now says something, over any sequence", () => {
    fc.assert(
      fc.property(fc.array(state, { minLength: 2, maxLength: 12 }), (seq) => {
        for (let i = 1; i < seq.length; i += 1) {
          const prev = seq[i - 1] as AnnounceState;
          const next = seq[i] as AnnounceState;
          expect(announcementsFor(prev, next)).toHaveLength(speaking(prev, next));
        }
      }),
      { numRuns: 300 },
    );
  });
  it("keeps a fixed order: stage, cut-in, family, degraded, connection, progress, result", () => {
    const prev: AnnounceState = { stage: 0, cutIn: "", familyAlerted: false, familyJoined: 0, degraded: false, connection: "online", progress: null, result: null };
    const next: AnnounceState = { stage: 3, cutIn: "cutin.line", familyAlerted: true, familyJoined: 1, degraded: true, connection: "offline", progress: "p.k", result: "r.k" };
    expect(announcementsFor(prev, next)).toEqual([
      "stage.3.plain", "cutin.line", "station.family.alerted", "station.family.joined", "station.badge.local", "station.offline.speech", "p.k", "r.k",
    ]);
  });
  it("uses the visible text's keys: the stage label key is the meter's", () => {
    const base: AnnounceState = { stage: 0, cutIn: "", familyAlerted: false, familyJoined: 0, degraded: false, connection: "online", progress: null, result: null };
    expect(announcementsFor(base, { ...base, stage: 2 })).toEqual(["stage.2.plain"]);
  });
});
