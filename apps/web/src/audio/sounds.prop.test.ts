// P35 · R8.1, R8.2, R8.3, R8.4: every sound stays within its limits.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { test } from "@fast-check/vitest";
import {
  GUARDIAN_KEEN_LIMITS,
  STATION_CUE_LIMITS,
  checkSound,
  type Phrase,
  type SoundLimits,
  type SoundSpec,
} from "./envelope.ts";
import { intrusionToneSpec, keenSpec, lowCueSpec } from "./sounds.ts";

const SETTINGS = fc.constantFrom(...(["calm", "full", "off"] as const));
const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const phraseArb = (startS: number): fc.Arbitrary<Phrase> =>
  fc.record({
    startS: fc.constant(startS),
    attackS: num(0, 1.5),
    holdS: num(0, 1),
    releaseS: num(0.05, 1.5),
    partials: fc.array(fc.record({ ratio: num(0.5, 4), gain: num(0, 0.2) }), { minLength: 1, maxLength: 3 }),
    f0StartHz: num(100, 600),
    pitchRatio: num(0.6, 1.1),
    wave: fc.constantFrom(...(["sine", "triangle"] as const)),
  }).map(({ pitchRatio, ...phrase }) => ({ ...phrase, f0EndHz: phrase.f0StartHz * pitchRatio }));

function onsets(first: number, gaps: readonly number[]): readonly number[] {
  return gaps.reduce<readonly number[]>((all, gap) => [...all, (all.at(-1) ?? first) + gap], [first]);
}

/** Phrases at generated onsets, some closer than 1/3 s, so every rule is exercised. */
const specArb: fc.Arbitrary<SoundSpec> = fc
  .record({
    masterGain: num(0, 1),
    // Gaps between onsets: half of them near the 1/3 s limit, so the onset rule is exercised.
    gaps: fc.array(fc.oneof(num(0, 0.7), num(0.3, 1.5), num(0.3, 4.5)), { maxLength: 4 }),
    first: num(0, 1),
  })
  .chain(({ masterGain, gaps, first }) =>
    fc
      .tuple(...onsets(first, gaps).map((startS) => phraseArb(startS)))
      .map((phrases) => ({ id: "generated", masterGain, phrases })),
  );

describe("P35 · R8.1, R8.2, R8.3, R8.4 shipped sounds", () => {
  test.prop([SETTINGS], { numRuns: 100 })("the keen, the low cue and the intrusion tone pass their limits", (setting) => {
    expect(checkSound(keenSpec(setting), GUARDIAN_KEEN_LIMITS)).toEqual([]);
    expect(checkSound(lowCueSpec(setting), STATION_CUE_LIMITS)).toEqual([]);
    expect(checkSound(intrusionToneSpec(setting), STATION_CUE_LIMITS)).toEqual([]);
  });
  test.prop([SETTINGS])("Off has no phrases and Calm has at most one keen phrase", (setting) => {
    if (setting === "off") expect(keenSpec(setting).phrases).toHaveLength(0);
    if (setting === "calm") expect(keenSpec(setting).phrases.length).toBeLessThanOrEqual(1);
  });
});

function meetsLimitsByDefinition(spec: SoundSpec, limits: SoundLimits): void {
  const sorted = [...spec.phrases].sort((a, b) => a.startS - b.startS);
  for (const phrase of sorted) {
    const amplitude = phrase.partials.reduce((sum, p) => sum + p.gain, 0) * spec.masterGain;
    expect(amplitude).toBeLessThanOrEqual(10 ** ((limits.peakDbfs + 1e-6) / 20));
    expect(phrase.attackS).toBeGreaterThanOrEqual(0.01);
    if (!limits.pitchMayRise) expect(phrase.f0EndHz).toBeLessThanOrEqual(phrase.f0StartHz);
    expect(phrase.startS + phrase.attackS + phrase.holdS + phrase.releaseS).toBeLessThanOrEqual(limits.maxDurationS);
  }
  expect(sorted.length).toBeLessThanOrEqual(limits.maxPhrases);
  if (sorted[0]) expect(sorted[0].attackS).toBeGreaterThanOrEqual(limits.firstAttackS);
  sorted.slice(1).forEach((p, i) => expect(p.startS - (sorted[i]?.startS ?? 0)).toBeGreaterThanOrEqual(1 / 3));
}

describe("P35 · R8.1 to R8.3 generated specs", () => {
  test.prop([specArb], { numRuns: 3_000 })("a spec that checkSound accepts meets the keen limits by definition", (spec) => {
    if (checkSound(spec, GUARDIAN_KEEN_LIMITS).length === 0) meetsLimitsByDefinition(spec, GUARDIAN_KEEN_LIMITS);
  });
  test.prop([specArb], { numRuns: 3_000 })("a spec that checkSound accepts meets the station limits by definition", (spec) => {
    if (checkSound(spec, STATION_CUE_LIMITS).length === 0) meetsLimitsByDefinition(spec, STATION_CUE_LIMITS);
  });
  it("the generator reaches both accepted and rejected specs (the property is not vacuous)", () => {
    const sample = fc.sample(specArb, { numRuns: 2_000, seed: 35 });
    const accepted = sample.filter((s) => checkSound(s, GUARDIAN_KEEN_LIMITS).length === 0).length;
    const station = sample.filter((s) => checkSound(s, STATION_CUE_LIMITS).length === 0).length;
    expect(accepted).toBeGreaterThanOrEqual(20);
    expect(station).toBeGreaterThanOrEqual(25);
    expect(accepted).toBeLessThan(sample.length);
  });
});
