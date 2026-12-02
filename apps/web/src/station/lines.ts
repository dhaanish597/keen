// Speaking a line: the owner's recording, else speech synthesis, else text (live-station 8.3).
// Recognition is paused while a line plays and resumes exactly once afterwards (4.4).
import { z } from "zod";
import { LangSchema, type Lang } from "@keen/engine";
import type { LineSource } from "./core/station-state.ts";
import { SPEECH_FALLBACK_MS, SPEECH_OUT_LANGS } from "./config.ts";
import type { SpeechActivity } from "./speech/speech-activity.ts";
import { speakOnce } from "./speech/speak.ts";
import { pickVoice, type VoiceLike } from "./speech/voices.ts";

export type SpeakItem = Readonly<{ key: string; source: LineSource; lang: Lang }>;

export const VoiceManifestSchema = z.record(LangSchema, z.array(z.string().regex(/^[a-z_.]+$/)));
export type VoiceManifest = z.infer<typeof VoiceManifestSchema>;
export const EMPTY_MANIFEST: VoiceManifest = { en: [], hi: [], ta: [] };

export function parseManifest(value: unknown): VoiceManifest {
  const parsed = VoiceManifestSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY_MANIFEST;
}

/** Reads `/voice/manifest.json`. Any problem means "no recordings": the voice or the text is used. */
export async function loadManifest(fetchFn: typeof fetch): Promise<VoiceManifest> {
  try {
    const response = await fetchFn("/voice/manifest.json");
    return response.ok ? parseManifest(await response.json()) : EMPTY_MANIFEST;
  } catch {
    return EMPTY_MANIFEST;
  }
}

export const operatorClipUrl = (lang: Lang, key: string): string => `/voice/${lang}/${key}.webm`;

export function resolveLine(
  key: string,
  lang: Lang,
  assets: VoiceManifest,
  voices: readonly VoiceLike[],
): SpeakItem {
  if (assets[lang].includes(key)) return { key, source: "operator", lang };
  if (pickVoice(voices, SPEECH_OUT_LANGS[lang]) !== null) return { key, source: "tts", lang };
  return { key, source: "text", lang };
}

export type LineDeps = Readonly<{
  recognition: Readonly<{ pause(): void; resume(): void }>;
  /** The line's text in its language, from i18n. */
  text: (key: string) => string;
  now: () => number;
  synth: SpeechSynthesis | null;
  voices: readonly SpeechSynthesisVoice[];
  makeUtterance: (text: string, lang: string, voice: SpeechSynthesisVoice | null) => SpeechSynthesisUtterance;
  /** Plays an operator or family clip and calls `done` once; null when clips are not available. */
  playClip: ((item: SpeakItem, done: (problem: string | null) => void) => void) | null;
  /** Lets the echo guard know when the station is speaking and what it said. */
  onSpeaking?: (activity: SpeechActivity) => void;
  fallbackMs?: number;
}>;

type Start = (item: SpeakItem, deps: LineDeps, finish: (problem: string | null) => void) => boolean;

const startSpeech: Start = (item, deps, finish) => {
  if (deps.synth === null) return false;
  const tag = SPEECH_OUT_LANGS[item.lang];
  const utterance = deps.makeUtterance(deps.text(item.key), tag, pickVoice(deps.voices, tag));
  speakOnce(deps.synth, utterance, { onDone: finish, fallbackMs: deps.fallbackMs ?? SPEECH_FALLBACK_MS });
  return true;
};

const startClip: Start = (item, deps, finish) => {
  if (deps.playClip === null) return false;
  deps.playClip(item, finish);
  return true;
};

/**
 * Plays one line and resolves exactly once: "done" when it ended, "failed" on an error or after the
 * 20 s fallback (Chrome sometimes never reports the end). A text line resolves at once.
 */
export function playLine(item: SpeakItem, deps: LineDeps): Promise<"done" | "failed"> {
  if (item.source === "text") return Promise.resolve("done");
  const start = item.source === "tts" ? startSpeech : startClip;
  if (item.source === "tts" ? deps.synth === null : deps.playClip === null) return Promise.resolve("failed");
  return new Promise((resolve) => {
    const spoken = deps.text(item.key);
    let finished = false;
    const finish = (problem: string | null): void => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      deps.onSpeaking?.({ speaking: false, lastEndAt: deps.now(), lastText: spoken });
      deps.recognition.resume();
      resolve(problem === null ? "done" : "failed");
    };
    const timer = setTimeout(() => finish("no end event"), deps.fallbackMs ?? SPEECH_FALLBACK_MS);
    deps.recognition.pause();
    deps.onSpeaking?.({ speaking: true, lastEndAt: null, lastText: spoken });
    if (!start(item, deps, finish)) finish("cannot start");
  });
}
