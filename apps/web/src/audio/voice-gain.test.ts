import { describe, expect, it } from "vitest";
import { MAX_VOICE_GAIN, VOICE_PEAK_DBFS, normaliseGain } from "./voice-gain.ts";

const target = 10 ** (VOICE_PEAK_DBFS / 20);

describe("normaliseGain", () => {
  it("targets -6 dBFS", () => {
    expect(VOICE_PEAK_DBFS).toBe(-6);
    expect(normaliseGain(Float32Array.of(0.25, -0.2, 0.1)) * 0.25).toBeCloseTo(target, 6);
  });
  it("lowers a clip that is louder than the target", () => {
    const gain = normaliseGain(Float32Array.of(1, -0.5));
    expect(gain).toBeCloseTo(target, 6);
    expect(gain).toBeLessThan(1);
  });
  it("leaves a clip that already peaks at -6 dBFS at gain 1", () => {
    expect(normaliseGain(Float32Array.of(target, -target))).toBeCloseTo(1, 5);
  });
  it("uses the negative peak too", () => {
    expect(normaliseGain(Float32Array.of(0.1, -0.4)) * 0.4).toBeCloseTo(target, 6);
  });
  it("caps the gain at 4x for a very quiet clip", () => {
    expect(MAX_VOICE_GAIN).toBe(4);
    expect(normaliseGain(Float32Array.of(0.01, -0.02))).toBe(4);
  });
  it("returns 1 for silence and for an empty clip", () => {
    expect(normaliseGain(new Float32Array(100))).toBe(1);
    expect(normaliseGain(new Float32Array(0))).toBe(1);
  });
  it("ignores samples that are not finite", () => {
    expect(normaliseGain(Float32Array.of(Number.NaN, 0.25, Number.POSITIVE_INFINITY)) * 0.25).toBeCloseTo(target, 6);
  });
});
