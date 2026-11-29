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
export {
  ECHO_SETTINGS,
  FATAL_RECOGNITION_ERRORS,
  RECOGNIZER_TIMING,
  SPEECH_FALLBACK_MS,
} from "../station/config.ts";
