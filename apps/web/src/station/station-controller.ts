// The station's start and stop, as a small controller around the browser adapters. It holds no
// scam logic: speech goes out through `onFinal`, and the session room comes from a port.
import type { Lang } from "@keen/engine";
import { ECHO_SETTINGS } from "./config.ts";
import { classifyEcho, shouldDropFinal } from "./speech/echo.ts";
import type { Recognizer, RecognizerEvent } from "./speech/recognizer.ts";
import type { SpeechActivity } from "./speech/speech-activity.ts";
import type { ListenPlan } from "./speech/lang.ts";
import type { WakeLock, WakeLockStatus } from "./wake-lock.ts";

/** What the station needs from the switchboard (lane G's client implements this). */
export interface SessionPort {
  /** Creates a live session and opens the room socket. False when either fails. */
  open(lang: Lang): Promise<boolean>;
  /** Sends `end_session` and closes the socket. */
  end(): void;
}

export type Heard = Readonly<{ text: string; at: number }>;

export type StationDeps = Readonly<{
  recognizerSupported: boolean;
  createRecognizer: (onEvent: (event: RecognizerEvent) => void) => Recognizer;
  unlockAudio: () => Promise<unknown>;
  createWakeLock: (onStatus: (status: WakeLockStatus) => void) => WakeLock;
  session: SessionPort | null;
  listen: (lang: Lang) => ListenPlan;
  lang: () => Lang;
  speech: () => SpeechActivity;
  now: () => number;
  /** A final that passed dedupe and the self-echo guard. */
  onFinal: (heard: Heard) => void;
  /** Called on stop, so the pipeline drops its transcript and engine state. */
  onReset: () => void;
}>;

export type StationViewState = Readonly<{
  phase: "idle" | "listening";
  micDenied: boolean;
  /** No live session or socket: the engine still runs on this device. */
  localOnly: boolean;
  wakeLock: WakeLockStatus;
  speechSupported: boolean;
  speechNoteKey: string | null;
  offlineSpeech: boolean;
  fatalError: string | null;
}>;

export interface StationController {
  start(): Promise<void>;
  stop(): Promise<void>;
  getState(): StationViewState;
  subscribe(listener: () => void): () => void;
  /** The last 50 finals, raw and in memory only. */
  recentFinals(): readonly Heard[];
  /** For the station's own speech: stops hearing, then hears again, without counting a restart. */
  pauseRecognition(): void;
  resumeRecognition(): void;
}

const MAX_RAW_FINALS = 50;
const MIC_ERRORS: readonly string[] = ["not-allowed", "service-not-allowed"];
const FATAL: readonly string[] = [...MIC_ERRORS, "audio-capture", "language-not-supported"];

export const INITIAL_STATE: StationViewState = {
  phase: "idle",
  micDenied: false,
  localOnly: true,
  wakeLock: "idle",
  speechSupported: true,
  speechNoteKey: null,
  offlineSpeech: false,
  fatalError: null,
};

/** The controller's private bookkeeping. The view state inside it is replaced, never edited. */
type Core = {
  state: StationViewState;
  finals: readonly Heard[];
  recognizer: Recognizer | null;
  wakeLock: WakeLock | null;
  sessionOpen: boolean;
  readonly listeners: Set<() => void>;
};

function patch(core: Core, changes: Partial<StationViewState>): void {
  core.state = { ...core.state, ...changes };
  for (const listener of [...core.listeners]) listener();
}

async function teardown(core: Core, deps: StationDeps): Promise<void> {
  const { recognizer, wakeLock } = core;
  core.recognizer = null;
  core.wakeLock = null;
  if (core.sessionOpen) deps.session?.end();
  core.sessionOpen = false;
  recognizer?.stop();
  await wakeLock?.release();
  core.finals = [];
  deps.onReset();
}

function handleFinal(core: Core, deps: StationDeps, event: Extract<RecognizerEvent, { type: "final" }>): void {
  const activity = deps.speech();
  const verdict = classifyEcho({
    ...ECHO_SETTINGS,
    text: event.text,
    at: event.at,
    speaking: activity.speaking,
    lastEndAt: activity.lastEndAt,
    cutInText: activity.lastText,
  });
  if (shouldDropFinal(verdict)) return;
  const heard = { text: event.text, at: event.at };
  core.finals = [...core.finals, heard].slice(-MAX_RAW_FINALS);
  patch(core, { offlineSpeech: false });
  deps.onFinal(heard);
}

function handleError(core: Core, deps: StationDeps, code: string): void {
  if (code === "network") return patch(core, { offlineSpeech: true });
  if (!FATAL.includes(code)) return;
  const micDenied = MIC_ERRORS.includes(code);
  patch(core, { phase: "idle", micDenied, fatalError: micDenied ? null : code });
  void teardown(core, deps);
}

async function openSession(deps: StationDeps): Promise<boolean> {
  try {
    return (await deps.session?.open(deps.lang())) === true;
  } catch {
    return false;
  }
}

/** Everything the tap does runs before the first await, so the browser still sees the gesture. */
async function startListening(core: Core, deps: StationDeps): Promise<void> {
  if (core.state.phase === "listening") return;
  if (!deps.recognizerSupported) return patch(core, { speechSupported: false });
  const plan = deps.listen(deps.lang());
  void deps.unlockAudio();
  core.wakeLock = deps.createWakeLock((wakeLock) => patch(core, { wakeLock }));
  void core.wakeLock.hold();
  const onEvent = (event: RecognizerEvent): void => {
    if (core.recognizer === null) return;
    if (event.type === "final") handleFinal(core, deps, event);
    else if (event.type === "error") handleError(core, deps, event.code);
  };
  core.recognizer = deps.createRecognizer(onEvent);
  core.recognizer.start(plan.recognitionLang);
  patch(core, { ...INITIAL_STATE, phase: "listening", speechNoteKey: plan.noteKey });
  core.sessionOpen = true;
  const opened = await openSession(deps);
  core.sessionOpen = opened;
  patch(core, { localOnly: !opened });
}

export function createStationController(deps: StationDeps): StationController {
  const core: Core = { state: INITIAL_STATE, finals: [], recognizer: null, wakeLock: null, sessionOpen: false, listeners: new Set() };
  return {
    start: () => startListening(core, deps),
    async stop() {
      if (core.state.phase === "idle" && core.recognizer === null) return;
      patch(core, { phase: "idle" });
      await teardown(core, deps);
    },
    getState: () => core.state,
    subscribe(listener) {
      core.listeners.add(listener);
      return () => void core.listeners.delete(listener);
    },
    recentFinals: () => core.finals,
    pauseRecognition: () => core.recognizer?.pause(),
    resumeRecognition: () => core.recognizer?.resume(),
  };
}
