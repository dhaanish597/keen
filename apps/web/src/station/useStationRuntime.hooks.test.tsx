// Replay's injection points on the station hook (replay-graveyard 1.3): a recogniser factory, the
// trace and end-of-call hooks, and the analyze limit.
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../AppProviders.tsx";
import type { EngineTrace } from "../replay/trace.ts";
import { createSettingsStore } from "../settings/settings-store.ts";
import type { CallEnd } from "./runtime.ts";
import type { Recognizer, RecognizerEvent } from "./speech/recognizer.ts";
import { fakeEffects, fakeRoom, memoryStorage } from "./test/fakes.ts";
import { useStationRuntime } from "./useStationRuntime.ts";
import { SCAM_LINES } from "./test/wire.ts";

const LINES = ["Hello, this is officer Sharma from the Cyber Crime Branch.", "you must not tell anyone and do not tell your family about this call, stay on the line"];

function setup() {
  const store = createSettingsStore(memoryStorage());
  let emit: (event: RecognizerEvent) => void = () => undefined;
  const recognizer: Recognizer = { start: vi.fn(), stop: vi.fn(), pause: vi.fn(), resume: vi.fn() };
  const traces: EngineTrace[] = [];
  const ends: CallEnd[] = [];
  const fetchFn = vi.fn(async () => new Response("{}", { status: 500 }));
  const room = fakeRoom();
  const wrapper = ({ children }: { children: ReactNode }) => <AppProviders store={store}>{children}</AppProviders>;
  const hook = renderHook(
    () =>
      useStationRuntime({
        room, fetchFn: fetchFn as unknown as typeof fetch, effects: fakeEffects(), privateStore: null,
        deps: { unlockAudio: async () => null, createWakeLock: () => ({ hold: async () => undefined, release: async () => undefined }) },
        recognizer: (onEvent) => ((emit = onEvent), recognizer),
        onTrace: (trace) => traces.push(trace),
        beforeClear: (end) => ends.push(end),
        limits: { maxAnalyze: 8 },
        callLang: "hi",
      }),
    { wrapper },
  );
  return { hook, room, recognizer, emit: (e: RecognizerEvent) => emit(e), traces, ends };
}

afterEach(cleanup);

describe("useStationRuntime injection", () => {
  it("listens through the injected recogniser and passes its finals through the real pipeline", async () => {
    const { hook, recognizer, emit, traces } = setup();
    await act(async () => hook.result.current.start());
    expect(recognizer.start).toHaveBeenCalledWith("en-IN");
    expect(hook.result.current.listening.phase).toBe("listening");
    act(() => emit({ type: "final", text: LINES[0] ?? "", confidence: 1, at: 100 }));
    expect(traces.some((t) => t.kind === "step" && t.source === "local")).toBe(true);
    expect(hook.result.current.view.station.displayedStage).toBeGreaterThanOrEqual(1);
  });

  it("hands the summary to beforeClear when listening stops", async () => {
    const { hook, emit, ends } = setup();
    await act(async () => hook.result.current.start());
    act(() => emit({ type: "final", text: LINES[0] ?? "", confidence: 1, at: 100 }));
    act(() => emit({ type: "final", text: LINES[1] ?? "", confidence: 1, at: 200 }));
    await act(async () => hook.result.current.stop());
    expect(ends).toHaveLength(1);
    expect(ends[0]?.token).toBe("tok-1");
    expect(ends[0]?.lang).toBe("hi");
    expect(ends[0]?.summary?.maxStage).toBeGreaterThanOrEqual(3);
  });
});

describe("useStationRuntime without a private store", () => {
  it("does not open IndexedDB when the store is switched off", async () => {
    const open = vi.fn(() => { throw new Error("must not open"); });
    vi.stubGlobal("indexedDB", { open });
    try {
      const { hook } = setup();
      await act(async () => hook.result.current.start());
      expect(open).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a recogniser error with the keen card open (bugfix-keen-card-self-close H1)", () => {
  async function toKeen() {
    const t = setup();
    await act(async () => t.hook.result.current.start());
    let at = 100;
    for (const line of SCAM_LINES) act(() => t.emit({ type: "final", text: line, confidence: 1, at: (at += 500) }));
    expect(t.hook.result.current.view.station.keen).toEqual({ fired: true, closed: false });
    return t;
  }
  it("keeps the card, stops the recogniser, and resets only when the card is held closed", async () => {
    const { hook, emit, recognizer } = await toKeen();
    await act(async () => emit({ type: "error", code: "audio-capture", message: "", at: 5_000 }));
    expect(hook.result.current.view.station.keen).toEqual({ fired: true, closed: false });
    expect(hook.result.current.listening).toMatchObject({ phase: "idle", stoppedOpen: true });
    expect(recognizer.stop).toHaveBeenCalledTimes(1);
    await act(async () => hook.result.current.closeKeen());
    expect(hook.result.current.view.station.keen).toEqual({ fired: false, closed: false });
    expect(hook.result.current.view.station.displayedStage).toBe(0);
    expect(hook.result.current.listening.stoppedOpen).toBe(false);
  });
  it("the user's Stop still resets at once", async () => {
    const { hook, emit } = await toKeen();
    await act(async () => emit({ type: "error", code: "not-allowed", message: "", at: 5_000 }));
    await act(async () => hook.result.current.stop());
    expect(hook.result.current.view.station.keen).toEqual({ fired: false, closed: false });
  });
});

describe("the room ends the session (bugfix-station-room-sync M2)", () => {
  it("opens a new session after the 60-minute alarm and not after a replacement", async () => {
    const { hook, room } = setup();
    await act(async () => hook.result.current.start());
    expect(room.opens()).toBe(1);
    await act(async () => room.emit({ type: "ended", reason: "replaced" }));
    expect(room.opens()).toBe(1);
    expect(hook.result.current.view.sessionOpen).toBe(false);
    await act(async () => room.emit({ type: "ended", reason: "expired" }));
    expect(room.opens()).toBe(2);
    expect(hook.result.current.view.sessionOpen).toBe(true);
    expect(hook.result.current.listening.localOnly).toBe(false);
  });
});

describe("useStationRuntime and Android voices", () => {
  it("asks speechSynthesis for its voices once when listening starts, so they are filled before a line is needed", async () => {
    const getVoices = vi.fn(() => []);
    vi.stubGlobal("speechSynthesis", { getVoices, addEventListener: vi.fn(), removeEventListener: vi.fn(), speaking: false, cancel: vi.fn(), speak: vi.fn() });
    try {
      const { hook } = setup();
      expect(getVoices).not.toHaveBeenCalled();
      await act(async () => hook.result.current.start());
      expect(getVoices).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
