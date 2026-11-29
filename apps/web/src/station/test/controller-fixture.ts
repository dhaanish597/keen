// The controller with fakes for the recogniser, the wake lock and the session port.
import { vi } from "vitest";
import type { Recognizer, RecognizerEvent } from "../speech/recognizer.ts";
import { IDLE_SPEECH, type SpeechActivity } from "../speech/speech-activity.ts";
import type { WakeLockStatus } from "../wake-lock.ts";
import { createStationController, type StationDeps } from "../station-controller.ts";
export function setup(over: Partial<StationDeps> = {}) {
  const calls: string[] = [];
  let emit: (event: RecognizerEvent) => void = () => undefined;
  let speech: SpeechActivity = IDLE_SPEECH;
  let wakeStatus: (status: WakeLockStatus) => void = () => undefined;
  const recognizer: Recognizer = {
    start: vi.fn((lang: string) => void calls.push(`recognizer.start ${lang}`)),
    stop: vi.fn(() => void calls.push("recognizer.stop")),
    pause: vi.fn(),
    resume: vi.fn(),
  };
  const session = {
    open: vi.fn(async () => (calls.push("session.open"), true)),
    end: vi.fn(() => void calls.push("session.end")),
  };
  const onFinal = vi.fn();
  const onReset = vi.fn(() => void calls.push("reset"));
  let keep = false;
  const deps: StationDeps = {
    recognizerSupported: true,
    createRecognizer: (onEvent) => ((emit = onEvent), recognizer),
    unlockAudio: vi.fn(async () => (calls.push("unlockAudio"), null)),
    createWakeLock: (onStatus) => {
      wakeStatus = onStatus;
      return {
        hold: vi.fn(async () => (calls.push("wake.hold"), onStatus("held"))),
        release: vi.fn(async () => (calls.push("wake.release"), onStatus("idle"))),
      };
    },
    session,
    listen: () => ({ recognitionLang: "en-IN", noteKey: null }),
    lang: () => "en",
    speech: () => speech,
    now: () => 10_000,
    onFinal,
    onReset,
    keepOpen: () => keep,
    ...over,
  };
  const station = createStationController(deps);
  return {
    station,
    calls,
    recognizer,
    session,
    onFinal,
    onReset,
    emit: (e: RecognizerEvent) => emit(e),
    setSpeech: (s: SpeechActivity) => void (speech = s),
    setKeepOpen: (value: boolean) => void (keep = value),
    wakeStatus: (s: WakeLockStatus) => wakeStatus(s),
    deps,
  };
}
export const final = (text: string, at = 10_000): RecognizerEvent => ({ type: "final", text, confidence: 0.9, at });
export const error = (code: string): RecognizerEvent => ({ type: "error", code, message: "", at: 10_000 });
export const settle = (): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, 0));
