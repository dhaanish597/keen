import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AMBIENT_LIMITS, atmosphereFor, type Atmosphere } from "./atmosphere.ts";
const stages = fc.constantFrom(0, 1, 2, 3, 4, 5) as fc.Arbitrary<0 | 1 | 2 | 3 | 4 | 5>;
const options = fc.record({ calm: fc.boolean(), reducedMotion: fc.boolean() });
const layers = (a: Atmosphere) => [a.grain, a.vignette, a.fog].filter((l) => l !== null);
describe("P40 · R8.1 to R8.3: the atmosphere stays within the motion limits and grows with the stage", () => {
  it("every layer is at most 8% opaque with a loop of at least 20 s, and the ring is at most 0.5 Hz", () => {
    fc.assert(fc.property(stages, options, (stage, opts) => {
      const a = atmosphereFor(stage, opts);
      for (const layer of layers(a)) {
        expect(layer.opacity).toBeGreaterThan(0);
        expect(layer.opacity).toBeLessThanOrEqual(AMBIENT_LIMITS.maxOpacity);
        expect(layer.loopS).toBeGreaterThanOrEqual(AMBIENT_LIMITS.minLoopS);
      }
      if (a.ringJacks !== null) {
        expect(a.ringJacks.hz).toBeLessThanOrEqual(AMBIENT_LIMITS.maxLampHz);
        expect(a.ringJacks.hz).toBeLessThanOrEqual(AMBIENT_LIMITS.maxFlashHz);
        expect(a.ringJacks.cycles).toBeGreaterThan(0);
      }
    }), { numRuns: 200 });
  });
  it("calm mode or reduced motion gives no layer and no ring", () => {
    fc.assert(fc.property(stages, options.filter((o) => o.calm || o.reducedMotion), (stage, opts) => {
      const a = atmosphereFor(stage, opts);
      expect(layers(a)).toEqual([]);
      expect(a.ringJacks).toBeNull();
    }), { numRuns: 100 });
  });
  it("for stages a <= b with the same options, everything present at a is present at b", () => {
    fc.assert(fc.property(stages, stages, options, (x, y, opts) => {
      const [a, b] = x <= y ? [atmosphereFor(x, opts), atmosphereFor(y, opts)] : [atmosphereFor(y, opts), atmosphereFor(x, opts)];
      for (const key of ["grain", "vignette", "fog", "ringJacks"] as const) if (a[key] !== null) expect(b[key]).not.toBeNull();
      if (a.pressureUnderline) expect(b.pressureUnderline).toBe(true);
    }), { numRuns: 200 });
  });
});
