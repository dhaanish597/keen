import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { INITIAL_VIEW, eventToEntry, reduceView, type RecognitionView } from "./events.ts";
import { createRecognizer, getRecognitionCtor, type Recognizer, type RecognizerEvent } from "../station/speech/recognizer.ts";
import type { SpeechActivity } from "../station/speech/speech-activity.ts";
import type { LogApi } from "./useLog.ts";

export interface RecognitionApi {
  readonly supported: boolean;
  readonly view: RecognitionView;
  start(lang: string): void;
  stop(): void;
  pause(): void;
  resume(): void;
}

export function useRecognition(log: LogApi, speechRef: RefObject<SpeechActivity>): RecognitionApi {
  const ctor = getRecognitionCtor(window);
  const [view, setView] = useState<RecognitionView>(INITIAL_VIEW);
  const recognizer = useRef<Recognizer | null>(null);
  const onEvent = useCallback(
    (event: RecognizerEvent): void => {
      setView((previous) => reduceView(previous, event));
      const entry = eventToEntry(event, speechRef.current);
      if (entry) log.add(entry);
    },
    [log.add, speechRef],
  );
  const get = useCallback((): Recognizer | null => {
    if (!ctor) return null;
    recognizer.current ??= createRecognizer({ create: () => new ctor(), now: Date.now, onEvent });
    return recognizer.current;
  }, [ctor, onEvent]);
  useEffect(() => () => recognizer.current?.stop(), []);
  const start = useCallback(
    (lang: string): void => {
      log.resetClock();
      setView({ ...INITIAL_VIEW, state: "listening" });
      get()?.start(lang);
    },
    [get, log.resetClock],
  );
  return {
    supported: ctor !== null,
    view,
    start,
    stop: () => get()?.stop(),
    pause: () => get()?.pause(),
    resume: () => get()?.resume(),
  };
}
