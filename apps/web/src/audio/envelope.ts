// Sounds are data. A SoundSpec is a list of envelope phrases, and pure functions check it against
// limits before an adapter schedules it on Web Audio (the-keen design, decision D36).

export type PartialTone = Readonly<{ ratio: number; gain: number }>;
export type Phrase = Readonly<{
  startS: number;
  attackS: number;
  holdS: number;
  releaseS: number;
  /** Summed partial gain is the phrase's peak amplitude before the master gain. */
  partials: readonly PartialTone[];
  f0StartHz: number;
  f0EndHz: number;
  wave: "sine" | "triangle";
}>;
export type SoundSpec = Readonly<{ id: string; masterGain: number; phrases: readonly Phrase[] }>;

export type SoundLimits = Readonly<{
  peakDbfs: number;
  minAttackS: number;
  firstAttackS: number;
  maxDurationS: number;
  maxPhrases: number;
  pitchMayRise: boolean;
}>;

export const STATION_CUE_LIMITS: SoundLimits = {
  peakDbfs: -12,
  minAttackS: 0.01,
  firstAttackS: 0.01,
  maxDurationS: 3,
  maxPhrases: 3,
  pitchMayRise: true,
};
export const GUARDIAN_KEEN_LIMITS: SoundLimits = {
  peakDbfs: -10,
  minAttackS: 0.01,
  firstAttackS: 0.8,
  maxDurationS: 12,
  maxPhrases: 3,
  pitchMayRise: false,
};

/** At most 3 onsets in any second: consecutive onsets are at least this far apart. */
export const MIN_ONSET_GAP_S = 1 / 3;
/** Floating point slack so a peak computed exactly at the limit is not rejected. */
const PEAK_EPSILON_DB = 1e-9;

function phrasePeak(phrase: Phrase): number {
  return phrase.partials.reduce((sum, partial) => sum + partial.gain, 0);
}

/** An upper bound: summed partial amplitudes before the compressor, which only lowers the level. */
export function peakDbfs(spec: SoundSpec): number {
  const peak = spec.phrases.reduce((max, phrase) => Math.max(max, phrasePeak(phrase)), 0) * spec.masterGain;
  return peak > 0 ? 20 * Math.log10(peak) : Number.NEGATIVE_INFINITY;
}

export function phraseEndS(phrase: Phrase): number {
  return phrase.startS + phrase.attackS + phrase.holdS + phrase.releaseS;
}

const finiteAtLeast = (value: number, min: number): boolean => Number.isFinite(value) && value >= min;

function invalidPhrase(phrase: Phrase, index: number): string | null {
  const numbers = [phrase.startS, phrase.holdS];
  const timesOk = numbers.every((n) => finiteAtLeast(n, 0)) && finiteAtLeast(phrase.attackS, 0) && finiteAtLeast(phrase.releaseS, 0);
  const pitchOk = finiteAtLeast(phrase.f0StartHz, 1) && finiteAtLeast(phrase.f0EndHz, 1);
  const partialsOk =
    phrase.partials.length > 0 &&
    phrase.partials.every((p) => finiteAtLeast(p.ratio, 0.01) && finiteAtLeast(p.gain, 0));
  return timesOk && pitchOk && partialsOk ? null : `invalid phrase ${index}: times, pitch and partials must be finite and positive`;
}

function invalidSpec(spec: SoundSpec): readonly string[] {
  const problems: string[] = [];
  if (!Number.isFinite(spec.masterGain) || spec.masterGain < 0 || spec.masterGain > 1) {
    problems.push("invalid master gain: must be between 0 and 1");
  }
  spec.phrases.forEach((phrase, index) => {
    const problem = invalidPhrase(phrase, index);
    if (problem) problems.push(problem);
  });
  return problems;
}

function checkAttacks(sorted: readonly Phrase[], limits: SoundLimits): readonly string[] {
  const problems: string[] = [];
  if (sorted.some((p) => p.attackS < limits.minAttackS)) {
    problems.push(`attack under ${limits.minAttackS * 1000} ms`);
  }
  const first = sorted[0];
  if (first && first.attackS < limits.firstAttackS) {
    problems.push(`first attack ${first.attackS} s is under ${limits.firstAttackS} s`);
  }
  return problems;
}

function checkTiming(sorted: readonly Phrase[], limits: SoundLimits): readonly string[] {
  const problems: string[] = [];
  const duration = sorted.reduce((max, phrase) => Math.max(max, phraseEndS(phrase)), 0);
  if (duration > limits.maxDurationS) problems.push(`duration ${duration} s is over ${limits.maxDurationS} s`);
  if (sorted.length > limits.maxPhrases) problems.push(`${sorted.length} phrases is over ${limits.maxPhrases}`);
  const tooClose = sorted.some((p, i) => i > 0 && p.startS - (sorted[i - 1]?.startS ?? 0) < MIN_ONSET_GAP_S);
  if (tooClose) problems.push("onsets closer than 1/3 s (more than 3 a second)");
  return problems;
}

/** Problems with a spec under the limits; an empty list means it is valid. */
export function checkSound(spec: SoundSpec, limits: SoundLimits): readonly string[] {
  const invalid = invalidSpec(spec);
  if (invalid.length > 0) return invalid;
  const sorted = [...spec.phrases].sort((a, b) => a.startS - b.startS);
  const problems: string[] = [];
  const peak = peakDbfs(spec);
  if (peak > limits.peakDbfs + PEAK_EPSILON_DB) problems.push(`peak ${peak.toFixed(2)} dBFS is over ${limits.peakDbfs} dBFS`);
  problems.push(...checkAttacks(sorted, limits), ...checkTiming(sorted, limits));
  if (!limits.pitchMayRise && sorted.some((p) => p.f0EndHz > p.f0StartHz)) {
    problems.push("pitch rises within a phrase");
  }
  return problems;
}
