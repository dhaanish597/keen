import {
  GUARDIAN_KEEN_LIMITS,
  STATION_CUE_LIMITS,
  checkSound,
  type Phrase,
  type SoundLimits,
  type SoundSpec,
} from "./envelope.ts";

export type StopSound = () => void;
const NOOP: StopSound = () => undefined;

function limitsFor(spec: SoundSpec): SoundLimits {
  return spec.id === "keen" ? GUARDIAN_KEEN_LIMITS : STATION_CUE_LIMITS;
}

function scheduleEnvelope(ctx: AudioContext, phrase: Phrase, at: number): GainNode {
  const envelope = ctx.createGain();
  const attackEnd = at + phrase.attackS;
  const holdEnd = attackEnd + phrase.holdS;
  envelope.gain.setValueAtTime(0, at);
  envelope.gain.linearRampToValueAtTime(1, attackEnd);
  envelope.gain.setValueAtTime(1, holdEnd);
  envelope.gain.linearRampToValueAtTime(0, holdEnd + phrase.releaseS);
  return envelope;
}

type Voice = Readonly<{ osc: OscillatorNode; level: GainNode }>;

function schedulePartial(ctx: AudioContext, phrase: Phrase, ratio: number, gain: number, at: number): Voice {
  const osc = ctx.createOscillator();
  const end = at + phrase.attackS + phrase.holdS + phrase.releaseS;
  osc.type = phrase.wave;
  osc.frequency.setValueAtTime(phrase.f0StartHz * ratio, at);
  osc.frequency.exponentialRampToValueAtTime(phrase.f0EndHz * ratio, end);
  osc.start(at);
  osc.stop(end + 0.05);
  const level = ctx.createGain();
  level.gain.setValueAtTime(gain, at);
  osc.connect(level);
  return { osc, level };
}

function schedulePhrase(ctx: AudioContext, master: GainNode, phrase: Phrase, at: number): readonly Voice[] {
  const envelope = scheduleEnvelope(ctx, phrase, at + phrase.startS);
  envelope.connect(master);
  return phrase.partials.map((partial) => {
    const voice = schedulePartial(ctx, phrase, partial.ratio, partial.gain, at + phrase.startS);
    voice.level.connect(envelope);
    return voice;
  });
}

/**
 * Schedules a checked spec on Web Audio at time `at` and returns a stop function. A spec that
 * breaks its limits throws in development and tests; a production build plays nothing for it.
 */
export function scheduleSound(
  ctx: AudioContext,
  out: AudioNode,
  spec: SoundSpec,
  at: number,
  limits: SoundLimits = limitsFor(spec),
): StopSound {
  const problems = checkSound(spec, limits);
  if (problems.length > 0) {
    if (import.meta.env.PROD) return NOOP;
    throw new Error(`sound "${spec.id}" breaks its limits: ${problems.join("; ")}`);
  }
  if (spec.phrases.length === 0) return NOOP;
  const master = ctx.createGain();
  master.gain.setValueAtTime(spec.masterGain, at);
  master.connect(out);
  const voices = spec.phrases.flatMap((phrase) => schedulePhrase(ctx, master, phrase, at));
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(0, now);
    for (const voice of voices) {
      voice.osc.stop(now);
      voice.osc.disconnect();
      voice.level.disconnect();
    }
    master.disconnect();
  };
}
