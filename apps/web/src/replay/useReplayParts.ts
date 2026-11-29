// The pieces of one Replay run, each a small hook: the scripted source and its timeline, the traces and
// call summary the station reports, the gate that holds the call while the station speaks or shows a
// modal, and the actions the controls call.
import type { DemoScript, Speed } from "@keen/engine";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { keenCardOpen } from "../keen/keen-flags.ts";
import { useSettings } from "../settings/SettingsProvider.tsx";
import type { CallEnd } from "../station/runtime.ts";
import type { Recognizer, RecognizerEvent } from "../station/speech/recognizer.ts";
import type { UseStationRuntime } from "../station/useStationRuntime.ts";
import { browserCallerVoice, type CallerVoice } from "./caller-voice.ts";
import { createDemoRoom, type DemoRoom, type DemoSession } from "./demo-room.ts";
import { createScriptedSource, type ScriptedSource, type ShownTurn } from "./scripted-source.ts";
import type { TimelineState } from "./timeline.ts";
import { appendTrace, type EngineTrace } from "./trace.ts";
import type { DemoSessionState } from "./useDemoSession.ts";

/** After the last turn the station waits this long, so the last model answer can still arrive. */
export const END_GRACE_MS = 2_500;

export type ReplayPhase = "creating" | "offer" | "local_offer" | "running" | "ended";

const everyMs = (ms: number, fn: () => void): (() => void) => {
  const id = setInterval(fn, ms);
  return () => clearInterval(id);
};

/** One room per run: the page remounts the run to start another. */
export function useReplayRoom(fetchFn: typeof fetch, WebSocketCtor?: typeof WebSocket): DemoRoom {
  return useMemo(
    () => createDemoRoom({ fetchFn, location: window.location, ...(WebSocketCtor ? { WebSocketCtor } : {}) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
}

/** The browser's voice, reading the Sound setting at the moment each turn starts. */
export function useCallerVoice(provided: CallerVoice | undefined): CallerVoice {
  const { settings } = useSettings();
  const sound = useRef(settings.sound);
  useEffect(() => void (sound.current = settings.sound));
  return useMemo(() => provided ?? browserCallerVoice(() => sound.current), [provided]);
}

export type CallSource = Readonly<{
  sourceRef: RefObject<ScriptedSource | null>;
  recognizer: (onEvent: (event: RecognizerEvent) => void) => Recognizer;
  timeline: TimelineState | null;
  turns: readonly ShownTurn[];
  speed: Speed;
  setSpeed: (speed: Speed) => void;
}>;

/** The scripted source (made when the station starts) and the React state mirrored from it. */
export function useCallSource(script: DemoScript, voice: CallerVoice): CallSource {
  const sourceRef = useRef<ScriptedSource | null>(null);
  const speedRef = useRef<Speed>(1);
  const [speed, setSpeedState] = useState<Speed>(1);
  const [timeline, setTimeline] = useState<TimelineState | null>(null);
  const [turns, setTurns] = useState<readonly ShownTurn[]>([]);
  const recognizer = useCallback(
    (onEvent: (event: RecognizerEvent) => void): Recognizer => {
      const source = createScriptedSource({ script, voice, now: () => Date.now(), onEvent, every: everyMs });
      source.setSpeed(speedRef.current);
      source.onTurn((turn) => setTurns((previous) => [...previous, turn]));
      source.subscribe(() => setTimeline(source.getState()));
      setTimeline(source.getState());
      sourceRef.current = source;
      return source;
    },
    [script, voice],
  );
  const setSpeed = useCallback((next: Speed): void => {
    speedRef.current = next;
    setSpeedState(next);
    sourceRef.current?.setSpeed(next);
  }, []);
  return { sourceRef, recognizer, timeline, turns, speed, setSpeed };
}

/** What the station reports: engine traces for the panel, and the summary when the call ends. */
export function useReplayRecord() {
  const [traces, setTraces] = useState<readonly EngineTrace[]>([]);
  const [callEnd, setCallEnd] = useState<CallEnd | null>(null);
  const onTrace = useCallback((trace: EngineTrace) => setTraces((previous) => appendTrace(previous, trace)), []);
  return { traces, callEnd, onTrace, onEnd: setCallEnd };
}

/**
 * The call waits while the station speaks and stops at its hang-up prompt and keen card, which are
 * modal. Both are read from the station's own state. `awaiting` is true once a modal has closed:
 * the page then offers Continue or End.
 */
export function useCallGate(station: UseStationRuntime, sourceRef: RefObject<ScriptedSource | null>) {
  const st = station.view.station;
  const speakingNow = st.speaking !== null || st.paused || st.queue.length > 0;
  const modalOpen = st.hangupPrompt || keenCardOpen(st.keen);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    sourceRef.current?.block(speakingNow || modalOpen);
  }, [speakingNow, modalOpen, sourceRef]);
  useEffect(() => {
    if (!modalOpen) return;
    sourceRef.current?.pausePlayback();
    setWaiting(true);
  }, [modalOpen, sourceRef]);
  return { awaiting: waiting && !modalOpen, release: () => setWaiting(false) };
}

export type ActionsInput = Readonly<{
  station: UseStationRuntime;
  call: CallSource;
  created: DemoSessionState;
  phase: ReplayPhase;
  setPhase: (phase: ReplayPhase) => void;
  release: () => void;
  openWindow?: ((url: string) => void) | undefined;
  endGraceMs?: number | undefined;
}>;

/** Start, open the family view, Continue and End; and the natural end after the last turn. */
export function useReplayActions(input: ActionsInput) {
  const { station, call, created, phase, setPhase, release } = input;
  const finish = useCallback(async (): Promise<void> => {
    await station.stop();
    setPhase("ended");
  }, [station, setPhase]);
  const endedNaturally = call.timeline?.ended === true && phase === "running";
  useEffect(() => {
    if (!endedNaturally) return;
    const timer = setTimeout(() => void finish(), input.endGraceMs ?? END_GRACE_MS);
    return () => clearTimeout(timer);
  }, [endedNaturally, finish, input.endGraceMs]);
  const start = useCallback((): void => {
    setPhase("running");
    void station.start();
    call.sourceRef.current?.play();
  }, [station, call.sourceRef, setPhase]);
  const openFamilyView = useCallback((): boolean => {
    if (created.phase !== "ready") return false;
    (input.openWindow ?? ((url: string) => void window.open(url, "_blank")))(created.session.demoGuardianUrl);
    return true;
  }, [created, input.openWindow]);
  const end = useCallback((): void => {
    call.sourceRef.current?.end();
    release();
    void finish();
  }, [call.sourceRef, release, finish]);
  const continueCall = useCallback((): void => {
    release();
    call.sourceRef.current?.play();
  }, [call.sourceRef, release]);
  return { start, openFamilyView, end, continueCall };
}

export const sessionOf = (created: DemoSessionState): DemoSession | null => (created.phase === "ready" ? created.session : null);
