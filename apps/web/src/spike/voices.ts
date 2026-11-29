export interface VoiceLike {
  readonly name: string;
  readonly lang: string;
  readonly localService: boolean;
}

// Android Chrome reports voice tags like hi_IN; browsers elsewhere use hi-IN.
function tag(lang: string): string {
  return lang.replace(/_/g, "-").toLowerCase();
}
function primary(lang: string): string {
  return tag(lang).split("-")[0] ?? "";
}

function rank(voice: VoiceLike, lang: string): number {
  const exact = tag(voice.lang) === tag(lang) ? 0 : 2;
  return exact + (voice.localService ? 0 : 1);
}

/** Voices for the language, best first: exact tag before same language, on-device before network. */
export function voicesForLang<T extends VoiceLike>(voices: readonly T[], lang: string): readonly T[] {
  return voices
    .filter((voice) => primary(voice.lang) === primary(lang))
    .map((voice, index) => ({ voice, index, score: rank(voice, lang) }))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((entry) => entry.voice);
}

export function pickVoice<T extends VoiceLike>(voices: readonly T[], lang: string): T | null {
  return voicesForLang(voices, lang)[0] ?? null;
}

export function describeVoice(voice: VoiceLike | null, lang: string): string {
  if (!voice) return `No ${lang} voice found. Browser default voice used.`;
  return `${voice.name} (${voice.lang}, ${voice.localService ? "on-device" : "network"})`;
}
