import { describe, expect, it, vi } from "vitest";
import type { Recognizer, RecognizerEvent } from "./speech/recognizer.ts";
import { IDLE_SPEECH, type SpeechActivity } from "./speech/speech-activity.ts";
import type { WakeLockStatus } from "./wake-lock.ts";
import { createStationController, type StationDeps } from "./station-controller.ts";

function setup(over: Partial<StationDeps> = {}) {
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
    wakeStatus: (s: WakeLockStatus) => wakeStatus(s),
    deps,
  };
}
const final = (text: string, at = 10_000): RecognizerEvent => ({ type: "final", text, confidence: 0.9, at });
const error = (code: string): RecognizerEvent => ({ type: "error", code, message: "", at: 10_000 });
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("start (live-station R3.1, R3.2)", () => {
  it("in the tap: unlocks audio, requests the wake lock and starts the recogniser, and only then opens the session", async () => {
    const { station, calls } = setup();
    await station.start();
    expect(calls).toEqual(["unlockAudio", "wake.hold", "recognizer.start en-IN", "session.open"]);
    expect(station.getState().phase).toBe("listening");
  });
  it("does all of it before the first await, so the browser still sees the tap", () => {
    const { station, calls } = setup();
    void station.start();
    expect(calls).toEqual(["unlockAudio", "wake.hold", "recognizer.start en-IN", "session.open"]);
  });
  it("survives a session port that throws at once", async () => {
    const { station } = setup({ session: { open: () => { throw new Error("sync"); }, end: vi.fn() } });
    await station.start();
    expect(station.getState()).toMatchObject({ phase: "listening", localOnly: true });
  });
  it("is not local-only when the session opens", async () => {
    const { station } = setup();
    await station.start();
    expect(station.getState().localOnly).toBe(false);
  });
  it("keeps listening locally when the session fails or throws", async () => {
    for (const open of [vi.fn(async () => false), vi.fn(async () => Promise.reject(new Error("down")))]) {
      const { station, recognizer } = setup({ session: { open, end: vi.fn() } });
      await station.start();
      expect(station.getState()).toMatchObject({ phase: "listening", localOnly: true });
      expect(recognizer.stop).not.toHaveBeenCalled();
    }
  });
  it("listens locally when there is no session port at all", async () => {
    const { station } = setup({ session: null });
    await station.start();
    expect(station.getState()).toMatchObject({ phase: "listening", localOnly: true });
  });
  it("listens in the language the Tamil gate chooses and exposes its note", async () => {
    const { station, calls } = setup({ listen: () => ({ recognitionLang: "en-IN", noteKey: "station.speech.ta_pending" }), lang: () => "ta" });
    await station.start();
    expect(calls).toContain("recognizer.start en-IN");
    expect(station.getState().speechNoteKey).toBe("station.speech.ta_pending");
  });
  it("does nothing, but says so, when the browser cannot recognise speech", async () => {
    const { station, calls } = setup({ recognizerSupported: false });
    await station.start();
    expect(calls).toEqual([]);
    expect(station.getState()).toMatchObject({ phase: "idle", speechSupported: false });
  });
  it("ignores a second start while listening", async () => {
    const { station, recognizer } = setup();
    await station.start();
    await station.start();
    expect(recognizer.start).toHaveBeenCalledTimes(1);
  });
});

describe("microphone and wake lock (R3.3, R3.4)", () => {
  it("explains a denied microphone, stops, and never retries by itself", async () => {
    const { station, emit, session, recognizer } = setup();
    await station.start();
    emit(error("not-allowed"));
    await settle();
    expect(station.getState()).toMatchObject({ phase: "idle", micDenied: true });
    expect(session.end).toHaveBeenCalledTimes(1);
    expect(recognizer.start).toHaveBeenCalledTimes(1);
  });
  it("treats service-not-allowed the same way, and other fatal errors as a stop with the code", async () => {
    const one = setup();
    await one.station.start();
    one.emit(error("service-not-allowed"));
    expect(one.station.getState().micDenied).toBe(true);
    const two = setup();
    await two.station.start();
    two.emit(error("language-not-supported"));
    expect(two.station.getState()).toMatchObject({ phase: "idle", micDenied: false, fatalError: "language-not-supported" });
  });
  it("clears the denied message when the user taps Start again", async () => {
    const { station, emit } = setup();
    await station.start();
    emit(error("not-allowed"));
    await station.start();
    expect(station.getState()).toMatchObject({ phase: "listening", micDenied: false });
  });
  it("shows the wake lock status and keeps listening when it fails", async () => {
    const { station, wakeStatus } = setup();
    await station.start();
    wakeStatus("failed");
    expect(station.getState()).toMatchObject({ phase: "listening", wakeLock: "failed" });
  });
});

describe("recognised speech (R4.5, R6.3)", () => {
  it("passes each final on, with the time it was heard, and nothing else", async () => {
    const { station, emit, onFinal } = setup();
    await station.start();
    emit({ type: "interim", text: "hel" });
    emit(final("hello there", 12_345));
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith({ text: "hello there", at: 12_345 });
  });
  it("drops a final heard while the station was speaking, and one that repeats the line just spoken", async () => {
    const { station, emit, onFinal, setSpeech } = setup();
    await station.start();
    setSpeech({ speaking: true, lastEndAt: null, lastText: "This is Keen, the operator." });
    emit(final("anything at all"));
    setSpeech({ speaking: false, lastEndAt: 9_000, lastText: "This is Keen, the operator. I am listening to this call." });
    emit(final("this is keen the operator i am listening"));
    expect(onFinal).not.toHaveBeenCalled();
  });
  it("keeps a caller's words just after speech when they do not repeat it", async () => {
    const { station, emit, onFinal, setSpeech } = setup();
    await station.start();
    setSpeech({ speaking: false, lastEndAt: 9_500, lastText: "This is Keen, the operator." });
    emit(final("you must send the money now"));
    expect(onFinal).toHaveBeenCalledTimes(1);
  });
  it("shows the offline note on a network error and clears it on the next final", async () => {
    const { station, emit } = setup();
    await station.start();
    emit(error("network"));
    expect(station.getState()).toMatchObject({ offlineSpeech: true, phase: "listening" });
    emit(final("hello again there"));
    expect(station.getState().offlineSpeech).toBe(false);
  });
  it("keeps at most the last 50 finals in memory", async () => {
    const { station, emit } = setup();
    await station.start();
    for (let i = 0; i < 60; i += 1) emit(final(`utterance number ${i}`, 10_000 + i));
    const kept = station.recentFinals();
    expect(kept).toHaveLength(50);
    expect(kept[0]?.text).toBe("utterance number 10");
  });
});

describe("stop (R3.5)", () => {
  it("sends end_session, stops the recogniser, releases the wake lock and drops everything from memory", async () => {
    const { station, calls, emit, onReset } = setup();
    await station.start();
    emit(final("some private words here"));
    calls.length = 0;
    await station.stop();
    expect(calls).toEqual(["session.end", "recognizer.stop", "wake.release", "reset"]);
    expect(station.recentFinals()).toEqual([]);
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(station.getState().phase).toBe("idle");
  });
  it("is safe to call when not listening, and twice", async () => {
    const { station, session } = setup();
    await station.stop();
    await station.start();
    await station.stop();
    await station.stop();
    expect(session.end).toHaveBeenCalledTimes(1);
  });
  it("ignores recogniser events that arrive after stop", async () => {
    const { station, emit, onFinal } = setup();
    await station.start();
    await station.stop();
    emit(final("late words from the recogniser"));
    expect(onFinal).not.toHaveBeenCalled();
    expect(station.recentFinals()).toEqual([]);
  });
  it("notifies subscribers of every change and lets them unsubscribe", async () => {
    const { station } = setup();
    const listener = vi.fn();
    const off = station.subscribe(listener);
    await station.start();
    expect(listener).toHaveBeenCalled();
    off();
    listener.mockClear();
    await station.stop();
    expect(listener).not.toHaveBeenCalled();
  });
});
describe("pausing for the station's own speech (R4.4)", () => {
  it("pauses and resumes the recogniser, and does nothing when it is not listening", async () => {
    const { station, recognizer } = setup();
    station.pauseRecognition();
    station.resumeRecognition();
    expect(recognizer.pause).not.toHaveBeenCalled();
    await station.start();
    station.pauseRecognition();
    station.resumeRecognition();
    expect(recognizer.pause).toHaveBeenCalledTimes(1);
    expect(recognizer.resume).toHaveBeenCalledTimes(1);
  });
});
