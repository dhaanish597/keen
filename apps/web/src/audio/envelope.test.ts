import { describe, expect, it } from "vitest";
import {
  GUARDIAN_KEEN_LIMITS,
  STATION_CUE_LIMITS,
  checkSound,
  peakDbfs,
  type Phrase,
  type SoundSpec,
} from "./envelope.ts";

const phrase = (over: Partial<Phrase> = {}): Phrase => ({
  startS: 0,
  attackS: 0.9,
  holdS: 0.6,
  releaseS: 1.5,
  partials: [{ ratio: 1, gain: 0.24 }, { ratio: 2, gain: 0.06 }],
  f0StartHz: 330,
  f0EndHz: 262,
  wave: "triangle",
  ...over,
});
const spec = (phrases: readonly Phrase[], masterGain = 0.8): SoundSpec => ({ id: "t", masterGain, phrases });

describe("peakDbfs", () => {
  it("is 0 dBFS for one full-scale partial at unit master gain", () => {
    expect(peakDbfs(spec([phrase({ partials: [{ ratio: 1, gain: 1 }] })], 1))).toBeCloseTo(0, 6);
  });
  it("is -6.02 dBFS at half gain", () => {
    expect(peakDbfs(spec([phrase({ partials: [{ ratio: 1, gain: 0.5 }] })], 1))).toBeCloseTo(-6.0206, 3);
  });
  it("sums the partials of a phrase and applies the master gain", () => {
    expect(peakDbfs(spec([phrase()]))).toBeCloseTo(20 * Math.log10(0.3 * 0.8), 6);
  });
  it("takes the loudest phrase", () => {
    const loud = phrase({ partials: [{ ratio: 1, gain: 0.5 }] });
    expect(peakDbfs(spec([phrase(), loud], 1))).toBeCloseTo(-6.0206, 3);
  });
  it("is minus infinity for silence", () => {
    expect(peakDbfs(spec([]))).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe("limits", () => {
  it("pins the numbers from the design", () => {
    expect(STATION_CUE_LIMITS).toEqual({ peakDbfs: -12, minAttackS: 0.01, firstAttackS: 0.01, maxDurationS: 3, maxPhrases: 3, pitchMayRise: true });
    expect(GUARDIAN_KEEN_LIMITS).toEqual({ peakDbfs: -10, minAttackS: 0.01, firstAttackS: 0.8, maxDurationS: 12, maxPhrases: 3, pitchMayRise: false });
  });
});

describe("checkSound", () => {
  const ok = spec([phrase(), phrase({ startS: 3.6 }), phrase({ startS: 7.2 })]);
  it("returns no problems for a valid keen", () => {
    expect(checkSound(ok, GUARDIAN_KEEN_LIMITS)).toEqual([]);
  });
  it("accepts silence", () => {
    expect(checkSound(spec([]), GUARDIAN_KEEN_LIMITS)).toEqual([]);
  });
  it("rejects a peak above the limit", () => {
    const loud = spec([phrase({ partials: [{ ratio: 1, gain: 0.9 }] })], 1);
    expect(checkSound(loud, GUARDIAN_KEEN_LIMITS).join()).toMatch(/peak/);
  });
  it("accepts a peak exactly at the limit", () => {
    const gain = 10 ** (-10 / 20);
    expect(checkSound(spec([phrase({ partials: [{ ratio: 1, gain }] })], 1), GUARDIAN_KEEN_LIMITS)).toEqual([]);
  });
  it("rejects any attack under 10 ms", () => {
    expect(checkSound(spec([phrase({ attackS: 0.009 })]), STATION_CUE_LIMITS).join()).toMatch(/attack/);
    expect(checkSound(spec([phrase({ attackS: 0.01 })]), STATION_CUE_LIMITS)).toEqual([]);
  });
  it("rejects a first keen attack under 0.8 s but allows later phrases to be quicker", () => {
    expect(checkSound(spec([phrase({ attackS: 0.7 })]), GUARDIAN_KEEN_LIMITS).join()).toMatch(/first attack/);
    expect(checkSound(spec([phrase(), phrase({ startS: 3.6, attackS: 0.2 })]), GUARDIAN_KEEN_LIMITS)).toEqual([]);
  });
  it("finds the first phrase by start time, not by array order", () => {
    const late = phrase({ startS: 3.6, attackS: 0.2 });
    expect(checkSound(spec([late, phrase()]), GUARDIAN_KEEN_LIMITS)).toEqual([]);
  });
  it("rejects a sound longer than the limit", () => {
    expect(checkSound(spec([phrase({ releaseS: 12 })]), GUARDIAN_KEEN_LIMITS).join()).toMatch(/duration/);
  });
  it("rejects more phrases than the limit", () => {
    const four = spec([0, 3.6, 7.2, 10.8].map((startS) => phrase({ startS, releaseS: 0.2 })));
    expect(checkSound(four, GUARDIAN_KEEN_LIMITS).join()).toMatch(/phrases/);
  });
  it("rejects onsets closer than a third of a second", () => {
    const quick = spec([phrase({ attackS: 0.02, holdS: 0.02, releaseS: 0.02 }), phrase({ startS: 0.3, attackS: 0.02, holdS: 0.02, releaseS: 0.02 })]);
    expect(checkSound(quick, STATION_CUE_LIMITS).join()).toMatch(/onset/);
    const fine = spec([phrase({ attackS: 0.02, holdS: 0.02, releaseS: 0.02 }), phrase({ startS: 1 / 3, attackS: 0.02, holdS: 0.02, releaseS: 0.02 })]);
    expect(checkSound(fine, STATION_CUE_LIMITS)).toEqual([]);
  });
  it("rejects a phrase whose pitch rises when the limits forbid it, and allows it otherwise", () => {
    const rising = spec([phrase({ f0StartHz: 262, f0EndHz: 330 })]);
    expect(checkSound(rising, GUARDIAN_KEEN_LIMITS).join()).toMatch(/pitch/);
    expect(checkSound(spec([phrase({ f0StartHz: 262, f0EndHz: 330, attackS: 0.3 })], 0.3), STATION_CUE_LIMITS)).toEqual([]);
  });
  it("accepts a flat pitch under the no-rise rule", () => {
    expect(checkSound(spec([phrase({ f0StartHz: 400, f0EndHz: 400 })]), GUARDIAN_KEEN_LIMITS)).toEqual([]);
  });
  it("rejects values that are not finite or are out of range", () => {
    expect(checkSound(spec([phrase({ f0StartHz: Number.NaN })]), STATION_CUE_LIMITS).join()).toMatch(/invalid/);
    expect(checkSound(spec([phrase({ holdS: -1 })]), STATION_CUE_LIMITS).join()).toMatch(/invalid/);
    expect(checkSound(spec([phrase({ partials: [] })]), STATION_CUE_LIMITS).join()).toMatch(/invalid/);
    expect(checkSound(spec([phrase()], 1.5), STATION_CUE_LIMITS).join()).toMatch(/invalid/);
  });
  it("reports every problem, not only the first", () => {
    const bad = spec([phrase({ attackS: 0.001, partials: [{ ratio: 1, gain: 1 }], f0StartHz: 100, f0EndHz: 200 })], 1);
    expect(checkSound(bad, GUARDIAN_KEEN_LIMITS).length).toBeGreaterThanOrEqual(3);
  });
});
