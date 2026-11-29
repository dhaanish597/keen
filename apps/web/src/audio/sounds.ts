// The sounds Keen makes, as checked data (see envelope.ts). The numbers are starting values:
// tests pin the limits, not the values. Nothing here touches Web Audio.
import type { SoundSetting } from "../settings/settings-store.ts";
import type { Phrase, SoundSpec } from "./envelope.ts";

export type { SoundSetting };

const SILENT = (id: string): SoundSpec => ({ id, masterGain: 0, phrases: [] });
/** Calm lowers station cues by 6 dB. */
const CALM_FACTOR = 0.5;

const KEEN_PHRASE: Phrase = {
  startS: 0,
  attackS: 0.9,
  holdS: 0.6,
  releaseS: 1.5,
  partials: [
    { ratio: 1, gain: 0.24 },
    { ratio: 2, gain: 0.06 },
  ],
  f0StartHz: 330,
  f0EndHz: 262,
  wave: "triangle",
};
const KEEN_STARTS_S = [0, 3.6, 7.2] as const;

/** The guardian keen: three falling phrases (Full), the first only (Calm), nothing (Off). */
export function keenSpec(setting: SoundSetting): SoundSpec {
  if (setting === "off") return SILENT("keen");
  const starts = setting === "calm" ? KEEN_STARTS_S.slice(0, 1) : KEEN_STARTS_S;
  return { id: "keen", masterGain: 0.8, phrases: starts.map((startS) => ({ ...KEEN_PHRASE, startS })) };
}

function cueGain(setting: SoundSetting, full: number): number {
  return setting === "calm" ? full * CALM_FACTOR : full;
}

/** The low cue before the family voice on the station. */
export function lowCueSpec(setting: SoundSetting): SoundSpec {
  if (setting === "off") return SILENT("low-cue");
  const phrase: Phrase = {
    startS: 0,
    attackS: 0.3,
    holdS: 0.4,
    releaseS: 0.6,
    partials: [{ ratio: 1, gain: 0.25 }],
    f0StartHz: 196,
    f0EndHz: 196,
    wave: "sine",
  };
  return { id: "low-cue", masterGain: cueGain(setting, 0.8), phrases: [phrase] };
}

/** One 0.15 s beep at 400 Hz. The station repeats it (see station/audio/intrusion-tone.ts). */
export function intrusionToneSpec(setting: SoundSetting): SoundSpec {
  if (setting === "off") return SILENT("intrusion");
  const phrase: Phrase = {
    startS: 0,
    attackS: 0.02,
    holdS: 0.08,
    releaseS: 0.05,
    partials: [{ ratio: 1, gain: 0.2 }],
    f0StartHz: 400,
    f0EndHz: 400,
    wave: "sine",
  };
  return { id: "intrusion", masterGain: cueGain(setting, 0.8), phrases: [phrase] };
}
