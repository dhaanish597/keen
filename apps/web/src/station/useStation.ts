import { useEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from "react";
import type { Lang } from "@keen/engine";
import { audioHub } from "../audio/context.ts";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { resolveListenLang } from "./speech/lang.ts";
import { createRecognizer, getRecognitionCtor } from "./speech/recognizer.ts";
import { IDLE_SPEECH, type SpeechActivity } from "./speech/speech-activity.ts";
import {
  createStationController,
  type Heard,
  type SessionPort,
  type StationController,
  type StationDeps,
  type StationViewState,
} from "./station-controller.ts";
import { browserWakeLockEnv, createWakeLock } from "./wake-lock.ts";

export type UseStationOptions = Readonly<{
  /** The switchboard client, once it exists. Without it the station listens locally. */
  session?: SessionPort | null;
  onFinal?: (heard: Heard) => void;
  onReset?: () => void;
  /** Test seam: replaces any of the browser adapters. */
  deps?: Partial<StationDeps>;
}>;

export type UseStation = Readonly<{
  state: StationViewState;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  /** After a card or prompt is held closed: finishes a stop that it put off. */
  settle: () => Promise<void>;
  /** The room ended the session under a listening station: open a new one, quietly. */
  reopenSession: () => Promise<void>;
  pause: () => void;
  resume: () => void;
  /** What the station's own speaker is doing; the line player updates it for the echo guard. */
  speech: RefObject<SpeechActivity>;
}>;

function browserDeps(speech: RefObject<SpeechActivity>, lang: () => Lang): StationDeps {
  const Ctor = getRecognitionCtor(window);
  return {
    recognizerSupported: Ctor !== null,
    createRecognizer: (onEvent) => createRecognizer({ create: () => new (Ctor as NonNullable<typeof Ctor>)(), now: () => Date.now(), onEvent }),
    unlockAudio: () => audioHub().unlock(),
    createWakeLock: (onStatus) => createWakeLock(browserWakeLockEnv(), onStatus),
    session: null,
    listen: resolveListenLang,
    lang,
    speech: () => speech.current,
    now: () => Date.now(),
    onFinal: () => undefined,
    onReset: () => undefined,
    keepOpen: () => false,
  };
}

/** The station's listening controller, wired to the browser and to the chosen language. */
export function useStation(options: UseStationOptions = {}): UseStation {
  const { settings } = useSettings();
  const langRef = useRef(settings.lang);
  const speech = useRef<SpeechActivity>(IDLE_SPEECH);
  const latest = useRef(options);
  useEffect(() => {
    langRef.current = settings.lang;
    latest.current = options;
  });
  const controller = useMemo<StationController>(
    () =>
      createStationController({
        ...browserDeps(speech, () => langRef.current),
        ...(options.session !== undefined ? { session: options.session } : {}),
        onFinal: (heard) => latest.current.onFinal?.(heard),
        onReset: () => latest.current.onReset?.(),
        ...options.deps,
      }),
    // The controller is created once per screen; options are read through `latest`.
    [],
  );
  useEffect(() => () => void controller.stop(), [controller]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  return { state, start: controller.start, stop: controller.stop, settle: controller.settle, reopenSession: controller.reopenSession, pause: controller.pauseRecognition, resume: controller.resumeRecognition, speech };
}
