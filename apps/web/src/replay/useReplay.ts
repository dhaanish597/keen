// One Replay run (replay-graveyard 2 to 6): a demo session, the scripted source in place of the
// microphone, and the station's own runtime on top. The page controls the call; the station reacts to
// it exactly as it reacts to a call heard through the speaker.
import type { DemoScript, Speed } from "@keen/engine";
import { useEffect, useState } from "react";
import type { CallEnd, StationEffects } from "../station/runtime.ts";
import { useStationRuntime, type UseStationRuntime } from "../station/useStationRuntime.ts";
import type { CallerVoice } from "./caller-voice.ts";
import type { DemoSession } from "./demo-room.ts";
import type { ShownTurn } from "./scripted-source.ts";
import type { TimelineState } from "./timeline.ts";
import { REPLAY_STATION_LIMITS, type EngineTrace } from "./trace.ts";
import { useDemoSession, useRoomReady } from "./useDemoSession.ts";
import {
  sessionOf, useCallerVoice, useCallGate, useCallSource, useReplayActions, useReplayRecord, useReplayRoom,
  type ReplayPhase,
} from "./useReplayParts.ts";

export { END_GRACE_MS, type ReplayPhase } from "./useReplayParts.ts";

export type UseReplayOptions = Readonly<{
  fetchFn?: typeof fetch;
  WebSocketCtor?: typeof WebSocket;
  voice?: CallerVoice;
  effects?: StationEffects;
  openWindow?: (url: string) => void;
  endGraceMs?: number;
}>;

export type UseReplay = Readonly<{
  phase: ReplayPhase;
  session: DemoSession | null;
  localReason: "rate_limited" | "failed" | null;
  familyOpened: boolean;
  /** The station socket is open (or the wait is over), so Play can go. */
  ready: boolean;
  station: UseStationRuntime;
  timeline: TimelineState | null;
  speed: Speed;
  /** The prompt or keen card closed: offer Continue or End. */
  awaiting: boolean;
  turns: readonly ShownTurn[];
  traces: readonly EngineTrace[];
  callEnd: CallEnd | null;
  noVoice: boolean;
  openFamilyView: () => void;
  start: () => void;
  play: () => void;
  pause: () => void;
  setSpeed: (speed: Speed) => void;
  continueCall: () => void;
  end: () => void;
}>;

const browserFetch: typeof fetch = (...args) => fetch(...args);

/** The phase follows the session until the run starts: offer, local offer, running, ended. */
function usePhase(created: ReturnType<typeof useDemoSession>) {
  const [phase, setPhase] = useState<ReplayPhase>("creating");
  useEffect(() => {
    if (created.phase === "ready") setPhase("offer");
    if (created.phase === "failed") setPhase("local_offer");
  }, [created.phase]);
  return [phase, setPhase] as const;
}

export function useReplay(script: DemoScript, options: UseReplayOptions = {}): UseReplay {
  const fetchFn = options.fetchFn ?? browserFetch;
  const room = useReplayRoom(fetchFn, options.WebSocketCtor);
  const created = useDemoSession(room, script.lang);
  const voice = useCallerVoice(options.voice);
  const call = useCallSource(script, voice);
  const record = useReplayRecord();
  const station = useStationRuntime({
    room, fetchFn, privateStore: null, keepSnapshot: false, recognizer: call.recognizer, callLang: script.lang, limits: REPLAY_STATION_LIMITS,
    onTrace: record.onTrace, beforeClear: record.onEnd, ...(options.effects ? { effects: options.effects } : {}),
  });
  const [phase, setPhase] = usePhase(created);
  const [familyOpened, setFamilyOpened] = useState(false);
  const gate = useCallGate(station, call.sourceRef);
  const actions = useReplayActions({ station, call, created, phase, setPhase, release: gate.release, openWindow: options.openWindow, endGraceMs: options.endGraceMs });
  return {
    phase, session: sessionOf(created), localReason: created.phase === "failed" ? created.reason : null, familyOpened,
    ready: useRoomReady(room, created.phase === "ready"), station, timeline: call.timeline, speed: call.speed,
    awaiting: gate.awaiting, turns: call.turns, traces: record.traces, callEnd: record.callEnd,
    noVoice: !voice.hasVoice(script.lang), start: actions.start, setSpeed: call.setSpeed, continueCall: actions.continueCall, end: actions.end,
    openFamilyView: () => setFamilyOpened(actions.openFamilyView()),
    play: () => call.sourceRef.current?.play(), pause: () => call.sourceRef.current?.pausePlayback(),
  };
}
