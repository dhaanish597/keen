// The caller's voice in Replay (replay-graveyard 3.2, 3.3): the browser's own speech synthesis reads
// each caller turn at 1.0 (1x) or 1.5 (2x). A user turn, Sound Off, a missing voice or a browser with
// no synthesis all give text only, shown for `0.4 s x words / speed`. A turn always resolves once.
import type { Lang } from "@keen/engine";
import type { SoundSetting } from "../settings/settings-store.ts";
import { SPEECH_FALLBACK_MS, SPEECH_OUT_LANGS } from "../station/config.ts";
import { speakOnce } from "../station/speech/speak.ts";
import { pickVoice } from "../station/speech/voices.ts";

export type VoiceSpeed = 1 | 2;
const RATE: Readonly<Record<VoiceSpeed, number>> = { 1: 1, 2: 1.5 };
const SECONDS_PER_WORD = 0.4;

export type SpeakRequest = Readonly<{ text: string; lang: Lang; speed: VoiceSpeed; speaker: "caller" | "user" }>;
export type CallerVoiceDeps = Readonly<{
  synth: SpeechSynthesis | null;
  makeUtterance: (text: string, lang: string, voice: SpeechSynthesisVoice, rate: number) => SpeechSynthesisUtterance;
  sound: () => SoundSetting;
}>;
export interface CallerVoice {
  /** Resolves when the turn has been shown for long enough. `spoken` says whether a voice read it. */
  speak(request: SpeakRequest): Promise<Readonly<{ spoken: boolean }>>;
  /** Stops speech and resolves the turn in progress. */
  cancel(): void;
  /** A voice for this language exists now (voices can load late). */
  hasVoice(lang: Lang): boolean;
}

const wordsOf = (text: string): number => text.trim().split(/\s+/).filter((word) => word !== "").length;
export const textOnlyMs = (text: string, speed: VoiceSpeed): number => Math.round((SECONDS_PER_WORD * 1000 * wordsOf(text)) / speed);

class Voice implements CallerVoice {
  private readonly deps: CallerVoiceDeps;
  private stop: (() => void) | null = null;
  constructor(deps: CallerVoiceDeps) {
    this.deps = deps;
  }
  private voiceFor(lang: Lang): SpeechSynthesisVoice | null {
    const synth = this.deps.synth;
    return synth === null ? null : pickVoice(synth.getVoices(), SPEECH_OUT_LANGS[lang]);
  }
  hasVoice = (lang: Lang): boolean => this.voiceFor(lang) !== null;
  cancel(): void {
    this.deps.synth?.cancel();
    this.stop?.();
  }
  speak(request: SpeakRequest): Promise<Readonly<{ spoken: boolean }>> {
    const voice = request.speaker === "caller" && this.deps.sound() !== "off" ? this.voiceFor(request.lang) : null;
    const synth = this.deps.synth;
    if (voice === null || synth === null) return this.showText(request);
    return new Promise((resolve) => {
      const finish = (): void => resolve({ spoken: true });
      this.stop = finish;
      const utterance = this.deps.makeUtterance(request.text, SPEECH_OUT_LANGS[request.lang], voice, RATE[request.speed]);
      speakOnce(synth, utterance, { onDone: finish, fallbackMs: SPEECH_FALLBACK_MS });
    });
  }
  private showText(request: SpeakRequest): Promise<Readonly<{ spoken: boolean }>> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ spoken: false }), textOnlyMs(request.text, request.speed));
      this.stop = () => {
        clearTimeout(timer);
        resolve({ spoken: false });
      };
    });
  }
}

export const createCallerVoice = (deps: CallerVoiceDeps): CallerVoice => new Voice(deps);

/** The browser's own synthesis, for the page. */
export function browserCallerVoice(sound: () => SoundSetting): CallerVoice {
  return createCallerVoice({
    synth: "speechSynthesis" in window ? window.speechSynthesis : null,
    makeUtterance: (text, lang, voice, rate) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.voice = voice;
      utterance.rate = rate;
      return utterance;
    },
    sound,
  });
}
