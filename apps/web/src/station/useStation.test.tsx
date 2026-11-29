import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import type { Recognizer, RecognizerEvent } from "./speech/recognizer.ts";
import type { StationDeps } from "./station-controller.ts";
import { useStation } from "./useStation.ts";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}
function setup(lang: "en" | "ta" = "en") {
  const store = createSettingsStore(memoryStorage());
  store.update({ lang });
  let emit: (e: RecognizerEvent) => void = () => undefined;
  const recognizer: Recognizer = { start: vi.fn(), stop: vi.fn(), pause: vi.fn(), resume: vi.fn() };
  const overrides: Partial<StationDeps> = {
    recognizerSupported: true,
    createRecognizer: (onEvent) => ((emit = onEvent), recognizer),
    unlockAudio: vi.fn(async () => null),
    createWakeLock: () => ({ hold: vi.fn(async () => undefined), release: vi.fn(async () => undefined) }),
    session: { open: vi.fn(async () => true), end: vi.fn() },
  };
  const wrapper = ({ children }: { children: ReactNode }) => <AppProviders store={store}>{children}</AppProviders>;
  const onFinal = vi.fn();
  const hook = renderHook(() => useStation({ deps: overrides, onFinal }), { wrapper });
  return { hook, recognizer, emit: (e: RecognizerEvent) => emit(e), overrides, onFinal };
}
afterEach(cleanup);

describe("useStation", () => {
  it("starts idle, listens after start and returns to idle after stop", async () => {
    const { hook, recognizer } = setup();
    expect(hook.result.current.state.phase).toBe("idle");
    await act(async () => hook.result.current.start());
    expect(hook.result.current.state.phase).toBe("listening");
    expect(recognizer.start).toHaveBeenCalledWith("en-IN");
    await act(async () => hook.result.current.stop());
    expect(hook.result.current.state.phase).toBe("idle");
    expect(recognizer.stop).toHaveBeenCalled();
  });
  it("uses the language from settings, with the Tamil gate", async () => {
    const { hook, recognizer } = setup("ta");
    await act(async () => hook.result.current.start());
    expect(recognizer.start).toHaveBeenCalledWith("en-IN");
    expect(hook.result.current.state.speechNoteKey).toBe("station.speech.ta_pending");
  });
  it("passes finals to the caller and re-renders on a denied microphone", async () => {
    const { hook, emit, onFinal } = setup();
    await act(async () => hook.result.current.start());
    act(() => emit({ type: "final", text: "hello there friend", confidence: 0.9, at: 5 }));
    expect(onFinal).toHaveBeenCalledWith({ text: "hello there friend", at: 5 });
    act(() => emit({ type: "error", code: "not-allowed", message: "", at: 6 }));
    expect(hook.result.current.state).toMatchObject({ phase: "idle", micDenied: true });
  });
  it("stops listening when the screen is left", async () => {
    const { hook, recognizer, overrides } = setup();
    await act(async () => hook.result.current.start());
    hook.unmount();
    await Promise.resolve();
    expect(recognizer.stop).toHaveBeenCalled();
    expect(overrides.session?.end).toHaveBeenCalled();
  });
  it("exposes a speech activity ref that the line player can update for the echo guard", () => {
    const { hook } = setup();
    expect(hook.result.current.speech.current.speaking).toBe(false);
  });
});
