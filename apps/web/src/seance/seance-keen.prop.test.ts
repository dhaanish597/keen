import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { initialKeenState, seanceKeenStep, type SeanceKeenEvent, type SeanceKeenState } from "./seance-keen.ts";
const events: fc.Arbitrary<readonly SeanceKeenEvent[]> = fc.array(
  fc.constantFrom<SeanceKeenEvent>({ kind: "trigger" }, { kind: "audio_unlocked" }, { kind: "closed" }), { maxLength: 40 },
);
const sound = fc.constantFrom("calm" as const, "full" as const, "off" as const);
function plays(list: readonly SeanceKeenEvent[], setting: "calm" | "full" | "off"): number {
  let state: SeanceKeenState = initialKeenState("abcdefghijklmnop");
  let count = 0;
  for (const e of list) {
    const out = seanceKeenStep(state, e, setting);
    state = out.state;
    if (out.play !== null) count += 1;
  }
  return count;
}
describe("P33 · R1.3 (séance part): the keen fires at most once per session", () => {
  it("returns a sound to play at most once for any history of triggers, unlocks and closes", () => {
    fc.assert(fc.property(events, sound, (list, setting) => { expect(plays(list, setting)).toBeLessThanOrEqual(1); }), { numRuns: 300 });
  });
  it("plays exactly once when a trigger is followed by an unlock before any close, and the setting is not Off", () => {
    fc.assert(fc.property(events, sound, (list, setting) => {
      const trigger = list.findIndex((e) => e.kind === "trigger");
      const before = list.slice(0, trigger < 0 ? 0 : trigger);
      const unlockedBefore = before.some((e) => e.kind === "audio_unlocked");
      const afterTrigger = trigger < 0 ? [] : list.slice(trigger + 1);
      const closeAt = afterTrigger.findIndex((e) => e.kind === "closed");
      const live = closeAt < 0 ? afterTrigger : afterTrigger.slice(0, closeAt);
      const expected = trigger >= 0 && setting !== "off" && (unlockedBefore || live.some((e) => e.kind === "audio_unlocked")) ? 1 : 0;
      expect(plays(list, setting)).toBe(expected);
    }), { numRuns: 300 });
  });
  it("a session that never sees a trigger never plays", () => {
    fc.assert(fc.property(fc.array(fc.constantFrom<SeanceKeenEvent>({ kind: "audio_unlocked" }, { kind: "closed" })), sound, (list, setting) => {
      expect(plays(list, setting)).toBe(0);
    }), { numRuns: 50 });
  });
});
