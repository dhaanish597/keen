import { useCallback, useMemo, useRef, useState } from "react";
import type { LangCode } from "./config.ts";
import { buildReport } from "./log.ts";
import { settingsLines } from "./report-settings.ts";
import { IDLE_SPEECH, type SpeechActivity } from "../station/speech/speech-activity.ts";
import { createToneEngine } from "./tone.ts";
import { useChecklist } from "./useChecklist.ts";
import { useCopyLog } from "./useCopyLog.ts";
import { useCutIn } from "./useCutIn.ts";
import { useLog } from "./useLog.ts";
import { useRecognition } from "./useRecognition.ts";
import { useVoices } from "./useVoices.ts";
import { useWakeLock } from "./useWakeLock.ts";
import { voicesForLang } from "../station/speech/voices.ts";

/** Wires every spike hook together so SpikePage only renders. */
export function useSpikeSession() {
  const [lang, setLang] = useState<LangCode>("en-IN");
  const [pauseWhileSpeaking, setPauseWhileSpeaking] = useState(true);
  const log = useLog();
  const speechRef = useRef<SpeechActivity>(IDLE_SPEECH);
  const recognition = useRecognition(log, speechRef);
  const voices = useVoices();
  const wakeLock = useWakeLock(recognition.view.state !== "stopped");
  const cutIn = useCutIn({ lang, voices, pauseWhileSpeaking, recognition, speechRef, log });
  const checklist = useChecklist();
  const tone = useMemo(createToneEngine, []);

  const playTone = useCallback((): void => {
    tone.play().then(
      () => log.note("info", "intrusion tone played (400 Hz, 0.15 s)"),
      (error: unknown) => log.note("error", `tone failed: ${error instanceof Error ? error.message : String(error)}`),
    );
  }, [log, tone]);

  const buildText = (): string =>
    buildReport({
      generatedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      entries: log.entries,
      settings: settingsLines({
        lang,
        pauseWhileSpeaking,
        voiceUsed: cutIn.voiceUsed,
        view: recognition.view,
        wakeLock,
        secureContext: window.isSecureContext,
        recognitionSupported: recognition.supported,
        checklist: checklist.list,
      }),
    });
  const copyLog = useCopyLog(buildText);
  const voiceNames = voicesForLang(voices, lang).map((v) => `${v.name} (${v.lang})`);
  return { lang, setLang, pauseWhileSpeaking, setPauseWhileSpeaking, log, recognition, voiceNames, wakeLock, cutIn, checklist, playTone, copyLog };
}
