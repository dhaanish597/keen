import type { Lang } from "@keen/engine";
import { FALLBACK_SPEECH_LANG, LIVE_SPEECH_LANGS } from "../config.ts";

export type ListenPlan = Readonly<{
  /** The BCP 47 tag the recogniser listens in. */
  recognitionLang: string;
  /** i18n key explaining a fallback, or null when the screen language is the listening language. */
  noteKey: string | null;
}>;

/** Live-station 4.6: Tamil listens in en-IN with a Tamil screen until it is device-verified. */
export function resolveListenLang(
  lang: Lang,
  table: Readonly<Record<Lang, string | null>> = LIVE_SPEECH_LANGS,
): ListenPlan {
  const verified = table[lang];
  if (verified !== null) return { recognitionLang: verified, noteKey: null };
  return { recognitionLang: FALLBACK_SPEECH_LANG, noteKey: lang === "ta" ? "station.speech.ta_pending" : null };
}
