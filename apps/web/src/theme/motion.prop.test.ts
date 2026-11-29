// P54 · R7.1 R7.2 R7.3: the motion plan obeys calm mode and reduced motion.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { motionPlan, type MotionInput } from "./motion.ts";
const inputs = fc.record({
  stage: fc.constantFrom(0, 1, 2, 3, 4, 5),
  mode: fc.constantFrom("night", "day"),
  reduced: fc.boolean(),
  view: fc.constantFrom("station", "guardian", "other"),
}) as fc.Arbitrary<MotionInput>;
describe("P54 · R7.1 R7.2 R7.3 motionPlan", () => {
  it("is still when reduced motion is on or the mode is day: no ambient layer, instant changes, nothing animated, no flashing", () => {
    fc.assert(
      fc.property(inputs, (input) => {
        fc.pre(input.reduced || input.mode === "day");
        expect(motionPlan(input)).toEqual({ ambient: false, transitionMs: 0, maxAnimated: 0, maxFlashHz: 0 });
      }),
      { numRuns: 200 },
    );
  });
  it("never animates more than one thing on the station and draws no ambient layer there", () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const plan = motionPlan({ ...input, view: "station" });
        expect(plan.maxAnimated).toBeLessThanOrEqual(1);
        expect(plan.ambient).toBe(false);
      }),
      { numRuns: 200 },
    );
  });
  it("never allows flashing above 3 Hz, and uses a 200 to 400 ms transition when it moves at all", () => {
    fc.assert(
      fc.property(inputs, (input) => {
        const plan = motionPlan(input);
        expect(plan.maxFlashHz).toBeLessThanOrEqual(3);
        if (plan.maxAnimated > 0) expect([200, 300, 400]).toContain(plan.transitionMs);
      }),
      { numRuns: 200 },
    );
  });
  it("is a pure function of its input", () => {
    fc.assert(fc.property(inputs, (input) => { expect(motionPlan(input)).toEqual(motionPlan({ ...input })); }), { numRuns: 100 });
  });
  it("gives the guardian view ambient layers from stage 1 in night mode, and none at stage 0", () => {
    expect(motionPlan({ stage: 0, mode: "night", reduced: false, view: "guardian" }).ambient).toBe(false);
    for (const stage of [1, 2, 3, 4, 5] as const) {
      const plan = motionPlan({ stage, mode: "night", reduced: false, view: "guardian" });
      expect(plan).toMatchObject({ ambient: true, maxAnimated: 3 });
    }
  });
});
