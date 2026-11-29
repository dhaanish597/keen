import { describe, expect, it } from "vitest";
import { AMBIENT_LIMITS, atmosphereFor } from "./atmosphere.ts";
const night = { calm: false, reducedMotion: false };
describe("atmosphereFor (seance-view R8.1 to R8.3)", () => {
  it("stage 0 is silent", () => {
    expect(atmosphereFor(0, night)).toEqual({ grain: null, vignette: null, fog: null, ringJacks: null, pressureUnderline: false });
  });
  it("stage 1 is the lamp only: no layer, no ringing (ui-design Escalation, D104)", () => {
    expect(atmosphereFor(1, night)).toEqual({ grain: null, vignette: null, fog: null, ringJacks: null, pressureUnderline: false });
  });
  it("stage 2 adds faint paper grain at the edge, nothing else", () => {
    const a = atmosphereFor(2, night);
    expect(a.grain).not.toBeNull();
    expect([a.vignette, a.fog, a.ringJacks]).toEqual([null, null, null]);
  });
  it("stage 3 adds the scorched edge (vignette and fog) and rings the jacks", () => {
    const a = atmosphereFor(3, night);
    expect([a.grain, a.vignette].every((l) => l !== null)).toBe(true);
    expect(a.fog).not.toBeNull();
    expect(a.ringJacks).toEqual({ hz: 0.5, cycles: 4 });
    expect(a.pressureUnderline).toBe(false);
  });
  it("stage 4 adds the pressure underline; stage 5 keeps everything and hosts the keen card", () => {
    expect(atmosphereFor(4, night).pressureUnderline).toBe(true);
    expect(atmosphereFor(5, night)).toEqual(atmosphereFor(4, night));
  });
  it("calm mode and reduced motion remove every layer and the ring, and keep the underline", () => {
    for (const opts of [{ calm: true, reducedMotion: false }, { calm: false, reducedMotion: true }, { calm: true, reducedMotion: true }]) {
      for (const stage of [0, 1, 2, 3, 4, 5] as const) {
        expect(atmosphereFor(stage, opts)).toEqual({ grain: null, vignette: null, fog: null, ringJacks: null, pressureUnderline: stage >= 4 });
      }
    }
  });
  it("the limits are 8% opacity, 20 s loops, 0.5 Hz lamps and 3 flashes a second", () => {
    expect(AMBIENT_LIMITS).toEqual({ maxOpacity: 0.08, minLoopS: 20, maxLampHz: 0.5, maxFlashHz: 3 });
  });
});
