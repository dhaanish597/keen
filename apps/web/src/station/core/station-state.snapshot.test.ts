// Regression for P29 (CI seed -1305927134): two reloads in a row lost the carried stage, so the
// same session came back at stage 0 instead of 5.
import { describe, expect, it } from "vitest";
import { INITIAL_STATION, type StationState } from "./station-step.ts";
import { toSnapshot } from "./station-state.ts";
describe("toSnapshot", () => {
  it("keeps a restored session's carried stage, so a second reload still carries it", () => {
    const restored: StationState = { ...INITIAL_STATION, sessionId: "abcdefghijklmnop", restored: true, displayedStage: 0, carriedStage: 5 };
    expect(toSnapshot(restored).displayedStage).toBe(5);
  });
  it("saves the displayed stage when nothing is carried", () => {
    const live: StationState = { ...INITIAL_STATION, sessionId: "abcdefghijklmnop", displayedStage: 3, carriedStage: 0 };
    expect(toSnapshot(live).displayedStage).toBe(3);
  });
});
