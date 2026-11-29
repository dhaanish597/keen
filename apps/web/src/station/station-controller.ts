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
  /** The keen card or the hang-up prompt is open: only a completed hold or the user's Stop may close it. */
  keepOpen: () => boolean;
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
  /** Listening stopped on a recogniser error, and the card or prompt that is open stays until it is closed. */
  stoppedOpen: boolean;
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
  /** After a card or prompt is held closed: finishes a stop that an open card put off. */
  settle(): Promise<void>;
  /** The room ended the session under a listening station: open a new one, quietly (bugfix-station-room-sync M2). */
  reopenSession(): Promise<void>;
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
  stoppedOpen: false,
};

/** The controller's private bookkeeping. The view state inside it is replaced, never edited. */
type Core = {
  state: StationViewState;
  finals: readonly Heard[];
  recognizer: Recognizer | null;
  wakeLock: WakeLock | null;
  sessionOpen: boolean;
  /** A fatal error stopped listening while a card or prompt was open: the reset waits for its close. */
  held: boolean;
  reopening: boolean;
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
  if (core.held) patch(core, { stoppedOpen: false });
  core.held = false;
  deps.onReset();
}
/** A fatal error with a card or prompt open: stop hearing, keep the session and everything on screen. */
async function stopListeningOnly(core: Core): Promise<void> {
  const { recognizer, wakeLock } = core;
  core.recognizer = null;
  core.wakeLock = null;
  core.held = true;
  core.finals = [];
  recognizer?.stop();
  await wakeLock?.release();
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
  const keep = deps.keepOpen();
  patch(core, { phase: "idle", micDenied, fatalError: micDenied ? null : code, stoppedOpen: keep });
  void (keep ? stopListeningOnly(core) : teardown(core, deps));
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
  const resumed = core.held && core.sessionOpen;
  core.held = false;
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
  patch(core, { ...INITIAL_STATE, phase: "listening", speechNoteKey: plan.noteKey, localOnly: !resumed });
  if (resumed) return;
  core.sessionOpen = true;
  const opened = await openSession(deps);
  core.sessionOpen = opened;
  patch(core, { localOnly: !opened });
}

/** One new session for a call in progress. The old one is gone already, so it is not ended. */
async function reopenSession(core: Core, deps: StationDeps): Promise<void> {
  if (core.state.phase !== "listening" || core.reopening) return;
  core.reopening = true;
  core.sessionOpen = true;
  patch(core, { localOnly: true });
  const opened = await openSession(deps);
  core.reopening = false;
  if (core.state.phase !== "listening") {
    if (opened) deps.session?.end();
    return;
  }
  core.sessionOpen = opened;
  patch(core, { localOnly: !opened });
}
export function createStationController(deps: StationDeps): StationController {
  const core: Core = { state: INITIAL_STATE, finals: [], recognizer: null, wakeLock: null, sessionOpen: false, held: false, reopening: false, listeners: new Set() };
  return {
    start: () => startListening(core, deps),
    async stop() {
      if (core.state.phase === "idle" && core.recognizer === null && !core.held) return;
      patch(core, { phase: "idle" });
      await teardown(core, deps);
    },
    reopenSession: () => reopenSession(core, deps),
    async settle() {
      if (!core.held || deps.keepOpen()) return;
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
