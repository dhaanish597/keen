// The station as the screens use it: the listening controller, the runtime that holds the rules,
// and the browser adapters, wired once. Tests replace the room, fetch and effects.
import type { Lang } from "@keen/engine";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { keenCardOpen } from "../keen/keen-flags.ts";
import { audioHub } from "../audio/context.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { createUnavailablePrivateStore, type OpenedStore, type PrivateStore } from "../private/store.ts";
import { usePrivateStore } from "../private/usePrivateStore.ts";
import { useSettings } from "../settings/SettingsProvider.tsx";
import type { SoundSetting } from "../settings/settings-store.ts";
import type { TFunction } from "../i18n/t.ts";
import { createBrowserEffects } from "./effects.ts";
import { EMPTY_MANIFEST, loadManifest, type VoiceManifest } from "./lines.ts";
import type { EngineTrace } from "../replay/trace.ts";
import { createRoom, type RoomConnection } from "./room.ts";
import { watchSecret } from "./secret-loader.ts";
import { createStationRuntime, type CallEnd, type StationEffects, type StationRuntime, type StationView } from "./runtime.ts";
import type { StationEvent } from "./core/station-step.ts";
import type { StationDeps, StationViewState } from "./station-controller.ts";
import type { Recognizer, RecognizerEvent } from "./speech/recognizer.ts";
import { IDLE_SPEECH, type SpeechActivity } from "./speech/speech-activity.ts";
import { primeVoices } from "./speech/voice-ready.ts";
import { useStation } from "./useStation.ts";

const TICK_MS = 250;
export type UseStationRuntimeOptions = Readonly<{
  /** Test seams: any of the browser parts can be replaced. */
  room?: RoomConnection;
  fetchFn?: typeof fetch;
  effects?: StationEffects;
  deps?: Partial<StationDeps>;
  privateStore?: PrivateStore | null;
  /**
   * Replay: a source with the recogniser's interface (a scripted call) instead of the microphone. Its
   * finals skip the echo guard, which exists for microphones.
   */
  recognizer?: (onEvent: (event: RecognizerEvent) => void) => Recognizer;
  /** Replay: every engine step and analyze call, for the "what the engine saw" panel. */
  onTrace?: (trace: EngineTrace) => void;
  /** Called once when a call that opened a session ends, before its memory is dropped. */
  beforeClear?: (end: CallEnd) => void;
  /** The language of the call, when it is not the screen's (a Hindi replay on an English screen). */
  callLang?: Lang;
  /**
   * Whether the reload snapshot is kept in `sessionStorage` (default true). Replay turns it off: a replay is
   * never resumed, so it must not leave a snapshot that the live station would find (bugfix-stale-station-snapshot).
   */
  keepSnapshot?: boolean;
  /** Replay asks the model at most 8 times; a live station keeps the scheduler's limit. */
  limits?: Readonly<{ maxAnalyze: number }>;
}>;
export type UseStationRuntime = Readonly<{
  listening: StationViewState;
  view: StationView;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  runtime: StationRuntime;
  /** The family set a secret word (never the word). */
  hasSecret: boolean;
  /** The prompt was held to dismiss. */
  dismissHangup: () => void;
  /** The mourning card was held to close. */
  closeKeen: () => void;
}>;
type Bridge = {
  pause: () => void;
  resume: () => void;
  speech: RefObject<SpeechActivity> | null;
  store: PrivateStore | null;
  manifest: VoiceManifest;
  /** The listening controller's `reopenSession`, set once it exists. */
  reopen: () => Promise<void>;
};

const NO_PRIVATE_STORE: OpenedStore = { store: createUnavailablePrivateStore(), available: false };
const browserFetch: typeof fetch = (...args) => fetch(...args);
const browserSynth = (): SpeechSynthesis | null => ("speechSynthesis" in window ? window.speechSynthesis : null);
const newId = (): string => crypto.randomUUID().replaceAll("-", "").slice(0, 16);

function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

function useManifest(bridge: RefObject<Bridge>, fetchFn: typeof fetch): void {
  useEffect(() => {
    let cancelled = false;
    void loadManifest(fetchFn).then((manifest) => {
      if (!cancelled) bridge.current.manifest = manifest;
    });
    return () => {
      cancelled = true;
    };
  }, [bridge, fetchFn]);
}

/**
 * The secret word is read from the private store and handed to the runtime, which masks with it. Until the store has answered
 * the runtime releases no text; a store that cannot be read is retried, and the screen says so (bugfix-secret-word-mask).
 */
type SecretSource = Readonly<{ kind: "pending" }> | Readonly<{ kind: "none" }> | Readonly<{ kind: "store"; store: PrivateStore }>;
const PENDING: SecretSource = { kind: "pending" };
const NO_SECRET_SOURCE: SecretSource = { kind: "none" };
/** Where the word comes from: no store at all (Replay), a store that is still opening, one that cannot open, or a store to read. */
function useSecretSource(provided: PrivateStore | null | undefined, opened: OpenedStore | null): SecretSource {
  return useMemo(() => {
    if (provided === null) return NO_SECRET_SOURCE;
    if (provided !== undefined) return { kind: "store", store: provided };
    if (opened === null) return PENDING;
    return opened.available ? { kind: "store", store: opened.store } : NO_SECRET_SOURCE;
  }, [provided, opened]);
}
function useSecretWord(runtime: StationRuntime, source: SecretSource, phase: string): void {
  useEffect(() => {
    if (source.kind === "pending") return;
    if (source.kind === "none") return runtime.setSecret({ kind: "none" });
    return watchSecret(runtime, source.store);
  }, [runtime, source, phase]);
}
function useHasSecret(store: PrivateStore | null): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (store === null) return setHas(false);
    let cancelled = false;
    void store.getSecret().then((secret) => !cancelled && setHas(secret.has), () => undefined);
    return () => void (cancelled = true);
  }, [store]);
  return has;
}

function useTicker(runtime: StationRuntime, listening: boolean): void {
  useEffect(() => {
    if (!listening) return;
    const id = setInterval(() => runtime.tick(), TICK_MS);
    return () => clearInterval(id);
  }, [runtime, listening]);
}

function buildEffects(bridge: RefObject<Bridge>, fetchFn: typeof fetch, live: Live): StationEffects {
  return createBrowserEffects({
    recognition: { pause: () => bridge.current.pause(), resume: () => bridge.current.resume() },
    lang: () => live.lang.current,
    sound: () => live.sound.current,
    text: (key) => live.t.current(key),
    manifest: () => bridge.current.manifest,
    hub: () => audioHub().get(),
    store: () => bridge.current.store,
    fetchFn,
    synth: browserSynth(),
    now: () => Date.now(),
    onSpeaking: (activity) => {
      if (bridge.current.speech) bridge.current.speech.current = activity;
    },
    vibrate: typeof navigator.vibrate === "function" ? (ms) => void navigator.vibrate(ms) : null,
  });
}

type Live = Readonly<{
  lang: RefObject<Lang>;
  sound: RefObject<SoundSetting>;
  t: RefObject<TFunction>;
}>;

function useCreated(options: UseStationRuntimeOptions, bridge: RefObject<Bridge>): StationRuntime {
  const latest = useLatest(options);
  const { settings } = useSettings();
  const { t } = useI18n();
  const live: Live = { lang: useLatest(settings.lang), sound: useLatest(settings.sound), t: useLatest(t) };
  return useMemo(() => {
    const fetchFn = options.fetchFn ?? browserFetch;
    const room = options.room ?? createRoom({ fetchFn, storage: window.localStorage, location: window.location });
    const effects = options.effects ?? buildEffects(bridge, fetchFn, live);
    return createStationRuntime({
      now: () => Date.now(), lang: () => latest.current.callLang ?? live.lang.current, room, fetchFn, effects, newId,
      sessionStorage: options.keepSnapshot === false ? null : window.sessionStorage,
      onTrace: (trace) => latest.current.onTrace?.(trace),
      // The 60-minute alarm ended the session: a station that is still listening opens a new one (M2).
      onSessionEnded: (reason) => void (reason === "expired" ? bridge.current.reopen() : undefined),
      beforeClear: (end) => latest.current.beforeClear?.(end),
      // The word is not known yet: no text is released until the store has answered (Replay has no store at all).
      secret: options.privateStore === null ? { kind: "none" } : { kind: "loading" },
      ...(options.limits ? { maxAnalyze: options.limits.maxAnalyze } : {}),
    });
    // One runtime per screen: its inputs are read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** The keen card or the hang-up prompt is on screen: a recogniser error must not close it. */
function cardOrPromptOpen(runtime: StationRuntime): boolean {
  const { station } = runtime.getView();
  return keenCardOpen(station.keen) || station.hangupPrompt;
}
/** A hold completed: close the card or prompt, then finish a stop that it put off (H1). */
function closeThenSettle(runtime: StationRuntime, settle: () => Promise<void>, event: StationEvent): void {
  runtime.dispatch(event);
  void settle();
}
export function useStationRuntime(options: UseStationRuntimeOptions = {}): UseStationRuntime {
  // `privateStore: null` (Replay) means no private store at all: it is not even opened (requirement 4.2).
  const opened = usePrivateStore(options.privateStore === null ? NO_PRIVATE_STORE : undefined);
  const store = options.privateStore === undefined ? (opened?.available ? opened.store : null) : options.privateStore;
  const bridge = useRef<Bridge>({ pause: () => undefined, resume: () => undefined, speech: null, store, manifest: EMPTY_MANIFEST, reopen: async () => undefined });
  const runtime = useCreated(options, bridge);
  const injected: Partial<StationDeps> = options.recognizer
    ? { recognizerSupported: true, createRecognizer: options.recognizer, speech: () => IDLE_SPEECH }
    : {};
  const station = useStation({
    session: runtime.port, onFinal: runtime.onFinal.bind(runtime), onReset: runtime.reset.bind(runtime),
    deps: { keepOpen: () => cardOrPromptOpen(runtime), ...injected, ...options.deps },
  });
  useEffect(() => {
    bridge.current = { ...bridge.current, pause: station.pause, resume: station.resume, speech: station.speech, store, reopen: station.reopenSession };
  }, [station.pause, station.resume, station.speech, station.reopenSession, store]);
  useManifest(bridge, options.fetchFn ?? browserFetch);
  useSecretWord(runtime, useSecretSource(options.privateStore, opened), station.state.phase);
  useTicker(runtime, station.state.phase === "listening");
  const hasSecret = useHasSecret(store);
  // Android returns no voices until the page has asked once: ask on the "Start listening" tap, before any line is needed.
  const start = useCallback(() => (primeVoices(browserSynth()), station.start()), [station.start]);
  const view = useSyncExternalStore(runtime.subscribe, runtime.getView, runtime.getView);
  return {
    listening: station.state, view, start, stop: station.stop, runtime, hasSecret,
    dismissHangup: () => closeThenSettle(runtime, station.settle, { kind: "hangup_dismissed" }),
    closeKeen: () => closeThenSettle(runtime, station.settle, { kind: "keen_closed" }),
  };
}
