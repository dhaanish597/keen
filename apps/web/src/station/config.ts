// Station settings that the recogniser, the echo guard and the speech lines share.
// Phrases and thresholds for scam detection live in the engine lexicon, never here.
import type { Lang } from "@keen/engine";

export const RECOGNIZER_TIMING = {
  restartDelayMs: 250,
  afterErrorDelayMs: 1_500,
  errorMemoryMs: 3_000,
  dedupeWindowMs: 10_000,
  dedupeKeep: 5,
} as const;

export const ECHO_SETTINGS = {
  graceMs: 1_500,
  overlapThreshold: 0.5,
  minOverlapWords: 3,
} as const;

// Chrome sometimes never fires utterance.onend; resume recognition anyway.
export const SPEECH_FALLBACK_MS = 20_000;

export const FATAL_RECOGNITION_ERRORS: readonly string[] = [
  "not-allowed",
  "service-not-allowed",
  "audio-capture",
  "language-not-supported",
];

/** Recognition language per UI language. Tamil stays null until the device check passes. */
export const LIVE_SPEECH_LANGS: Readonly<Record<Lang, string | null>> = {
  en: "en-IN",
  hi: "hi-IN",
  ta: null,
};

/** What the station listens in when the UI language has no verified recognition language. */
export const FALLBACK_SPEECH_LANG = "en-IN";

/** Language tags for speaking a line out loud. Speaking Tamil needs no device-verified recognition. */
export const SPEECH_OUT_LANGS: Readonly<Record<Lang, string>> = { en: "en-IN", hi: "hi-IN", ta: "ta-IN" };
