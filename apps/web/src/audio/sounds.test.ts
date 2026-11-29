import { describe, expect, it } from "vitest";
import { GUARDIAN_KEEN_LIMITS, STATION_CUE_LIMITS, checkSound, peakDbfs } from "./envelope.ts";
import { intrusionToneSpec, keenSpec, lowCueSpec } from "./sounds.ts";

describe("keenSpec", () => {
  it("full: three falling phrases at 0, 3.6 and 7.2 s with a 0.9 s first attack, about -12.4 dBFS", () => {
    const spec = keenSpec("full");
    expect(spec.phrases.map((p) => p.startS)).toEqual([0, 3.6, 7.2]);
    expect(spec.phrases.every((p) => p.attackS === 0.9 && p.f0EndHz < p.f0StartHz)).toBe(true);
    expect(peakDbfs(spec)).toBeCloseTo(-12.4, 1);
  });
  it("calm: only the first phrase", () => {
    const spec = keenSpec("calm");
    expect(spec.phrases).toHaveLength(1);
    expect(spec.phrases[0]).toEqual(keenSpec("full").phrases[0]);
  });
  it("off: no phrases and no sound", () => {
    expect(keenSpec("off").phrases).toEqual([]);
    expect(peakDbfs(keenSpec("off"))).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe("lowCueSpec", () => {
  it("full: one sine phrase at 196 Hz, about -14 dBFS", () => {
    const spec = lowCueSpec("full");
    expect(spec.phrases).toHaveLength(1);
    expect(spec.phrases[0]).toMatchObject({ wave: "sine", f0StartHz: 196, attackS: 0.3, holdS: 0.4, releaseS: 0.6 });
    expect(peakDbfs(spec)).toBeCloseTo(-14, 0);
  });
  it("calm: exactly 6 dB quieter than full", () => {
    expect(peakDbfs(lowCueSpec("full")) - peakDbfs(lowCueSpec("calm"))).toBeCloseTo(6.0206, 3);
  });
  it("off: no phrases", () => {
    expect(lowCueSpec("off").phrases).toEqual([]);
  });
});

describe("intrusionToneSpec", () => {
  it("full: one 400 Hz sine tone that is on for 0.15 s with a 20 ms attack", () => {
    const [tone] = intrusionToneSpec("full").phrases;
    expect(tone).toMatchObject({ wave: "sine", f0StartHz: 400, f0EndHz: 400, attackS: 0.02 });
    expect((tone?.attackS ?? 0) + (tone?.holdS ?? 0) + (tone?.releaseS ?? 0)).toBeCloseTo(0.15, 6);
  });
  it("calm is 6 dB quieter and off is silent", () => {
    expect(peakDbfs(intrusionToneSpec("full")) - peakDbfs(intrusionToneSpec("calm"))).toBeCloseTo(6.0206, 3);
    expect(intrusionToneSpec("off").phrases).toEqual([]);
  });
});

describe("limits for every setting (P35, examples)", () => {
  it.each(["calm", "full", "off"] as const)("%s passes its limits", (setting) => {
    expect(checkSound(keenSpec(setting), GUARDIAN_KEEN_LIMITS)).toEqual([]);
    expect(checkSound(lowCueSpec(setting), STATION_CUE_LIMITS)).toEqual([]);
    expect(checkSound(intrusionToneSpec(setting), STATION_CUE_LIMITS)).toEqual([]);
  });
});
