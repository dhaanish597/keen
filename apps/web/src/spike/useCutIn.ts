import { useCallback, useState, type RefObject } from "react";
import { CUT_IN_TEXT, SPEECH_FALLBACK_MS, type LangCode } from "./config.ts";
import { speakOnce } from "../station/speech/speak.ts";
import type { SpeechActivity } from "../station/speech/speech-activity.ts";
import type { LogApi } from "./useLog.ts";
import { describeVoice, pickVoice } from "../station/speech/voices.ts";

export interface CutInApi {
  readonly speaking: boolean;
  readonly voiceUsed: string | null;
  speak(): void;
}

export interface CutInArgs {
  readonly lang: LangCode;
  readonly voices: readonly SpeechSynthesisVoice[];
  readonly pauseWhileSpeaking: boolean;
  readonly recognition: { pause(): void; resume(): void };
  readonly speechRef: RefObject<SpeechActivity>;
  readonly log: LogApi;
}

function buildUtterance(lang: LangCode, voice: SpeechSynthesisVoice | null): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(CUT_IN_TEXT[lang]);
  utterance.lang = lang;
  if (voice) utterance.voice = voice;
  return utterance;
}

export function useCutIn(args: CutInArgs): CutInApi {
  const { lang, voices, pauseWhileSpeaking, recognition, speechRef, log } = args;
  const [speaking, setSpeaking] = useState(false);
  const [voiceUsed, setVoiceUsed] = useState<string | null>(null);

  const finish = useCallback(
    (problem: string | null, resume: boolean): void => {
      speechRef.current = { ...speechRef.current, speaking: false, lastEndAt: Date.now() };
      setSpeaking(false);
      if (resume) recognition.resume();
      log.note(problem ? "error" : "info", problem ? `cut-in problem: ${problem}` : "cut-in finished");
    },
    [log, recognition, speechRef],
  );

  const speak = useCallback((): void => {
    if (!("speechSynthesis" in window)) {
      log.note("error", "speechSynthesis is not supported in this browser");
      return;
    }
    const voice = pickVoice(voices, lang);
    const used = describeVoice(voice, lang);
    setVoiceUsed(used);
    if (pauseWhileSpeaking) recognition.pause();
    speechRef.current = { speaking: true, lastEndAt: null, lastText: CUT_IN_TEXT[lang] };
    setSpeaking(true);
    const mode = pauseWhileSpeaking ? "recognition paused" : "recognition left running";
    log.note("info", `cut-in speaking: ${lang}, voice ${used}, ${mode}`);
    speakOnce(window.speechSynthesis, buildUtterance(lang, voice), {
      fallbackMs: SPEECH_FALLBACK_MS,
      onDone: (problem) => finish(problem, pauseWhileSpeaking),
    });
  }, [finish, lang, log, pauseWhileSpeaking, recognition, speechRef, voices]);

  return { speaking, voiceUsed, speak };
}
