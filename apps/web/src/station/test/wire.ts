// The station without React: the real controller and the real runtime, wired the way
// `useStationRuntime` wires them, with fakes for the room, the sound and the recogniser. Property tests
// drive it with a sequence of operations.
import { keenCardOpen } from "../../keen/keen-flags.ts";
import { createStationRuntime, type StationRuntime } from "../runtime.ts";
import { createStationController, type StationController } from "../station-controller.ts";
import type { Recognizer, RecognizerEvent } from "../speech/recognizer.ts";
import { IDLE_SPEECH } from "../speech/speech-activity.ts";
import { fakeEffects, fakeRoom, memoryStorage, type FakeEffects, type FakeRoom } from "./fakes.ts";
export type Wire = Readonly<{
  controller: StationController;
  runtime: StationRuntime;
  room: FakeRoom;
  fx: FakeEffects;
  store: ReturnType<typeof memoryStorage>;
  recognizerStops: () => number;
  say: (text: string) => void;
  error: (code: string) => void;
  advance: (ms: number) => void;
  /** The 2 s hold on the keen card completed (the hook's `closeKeen`). */
  closeKeen: () => Promise<void>;
  /** The 2 s hold on the hang-up prompt completed (the hook's `dismissHangup`). */
  dismissHangup: () => Promise<void>;
  cardOpen: () => boolean;
  promptOpen: () => boolean;
}>;
export type WireOptions = Readonly<{ sessionId?: string; storage?: ReturnType<typeof memoryStorage> }>;
export function createWire(options: WireOptions = {}): Wire {
  const room = fakeRoom({ sessionId: options.sessionId ?? "abcdefghijklmnop", token: "tok-1", telegramGuardians: 0 });
  const fx = fakeEffects();
  const store = options.storage ?? memoryStorage();
  let clock = 1_000;
  let n = 0;
  let stops = 0;
  let emit: (event: RecognizerEvent) => void = () => undefined;
  let reopen: () => Promise<void> = async () => undefined;
  const runtime = createStationRuntime({
    now: () => clock, lang: () => "en", room, fetchFn: (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch,
    sessionStorage: store, effects: fx, newId: () => `id${(n += 1)}`.padEnd(8, "x"),
    // As `useStationRuntime` wires it: only the 60-minute alarm opens a new session.
    onSessionEnded: (reason) => void (reason === "expired" ? reopen() : undefined),
  });
  const recognizer: Recognizer = { start: () => undefined, stop: () => void (stops += 1), pause: () => undefined, resume: () => undefined };
  const cardOpen = (): boolean => keenCardOpen(runtime.getView().station.keen);
  const promptOpen = (): boolean => runtime.getView().station.hangupPrompt;
  const controller = createStationController({
    recognizerSupported: true,
    createRecognizer: (onEvent) => ((emit = onEvent), recognizer),
    unlockAudio: async () => null,
    createWakeLock: () => ({ hold: async () => undefined, release: async () => undefined }),
    session: runtime.port,
    listen: () => ({ recognitionLang: "en-IN", noteKey: null }),
    lang: () => "en",
    speech: () => IDLE_SPEECH,
    now: () => clock,
    onFinal: (heard) => runtime.onFinal(heard),
    onReset: () => runtime.reset(),
    keepOpen: () => cardOpen() || promptOpen(),
  });
  reopen = controller.reopenSession;
  return {
    controller, runtime, room, fx, store, recognizerStops: () => stops, cardOpen, promptOpen,
    say: (text) => emit({ type: "final", text, confidence: 0.9, at: (clock += 500) }),
    error: (code) => emit({ type: "error", code, message: "", at: clock }),
    advance: (ms) => void (clock += ms),
    closeKeen: async () => { runtime.dispatch({ kind: "keen_closed" }); await controller.settle(); },
    dismissHangup: async () => { runtime.dispatch({ kind: "hangup_dismissed" }); await controller.settle(); },
  };
}
export const SCAM_LINES = [
  "I am officer from the cyber crime police, you are under arrest",
  "you must not tell anyone, do not tell your family",
  "transfer the money to the safe account now, send the amount by UPI today",
] as const;
