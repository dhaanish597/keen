// Spike settings. Throwaway: these numbers are for the feasibility test only.
export const LANGS = [
  { code: "en-IN", label: "English (en-IN)" },
  { code: "hi-IN", label: "Hindi (hi-IN)" },
  { code: "ta-IN", label: "Tamil (ta-IN)" },
] as const;

export type LangCode = (typeof LANGS)[number]["code"];

export const CUT_IN_TEXT: Readonly<Record<LangCode, string>> = {
  "en-IN": "This is Keen, the operator. This call may be a scam. Please do not share any numbers.",
  "hi-IN": "Main Keen hoon, operator. Yeh call scam ho sakti hai. Koi number mat batana.",
  "ta-IN": "Naan Keen, operator. Indha call scam-aaga irukkalaam. Endha number-um sollaadheenga.",
};

export function isLangCode(value: string): value is LangCode {
  return LANGS.some((lang) => lang.code === value);
}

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
