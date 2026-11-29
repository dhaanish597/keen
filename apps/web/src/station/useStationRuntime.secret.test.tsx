// The station hook and the secret word (bugfix-secret-word-mask, Expected 5): no text leaves until the store has answered,
// and a store that cannot be read keeps the text on the device and says so.
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../AppProviders.tsx";
import { PrivateStoreError, createMemoryPrivateStore, type PrivateStore, type Secret } from "../private/store.ts";
import { createSettingsStore } from "../settings/settings-store.ts";
import type { Recognizer, RecognizerEvent } from "./speech/recognizer.ts";
import { fakeEffects, fakeRoom, memoryStorage } from "./test/fakes.ts";
import { useStationRuntime } from "./useStationRuntime.ts";

function setup(privateStore: PrivateStore) {
  const settings = createSettingsStore(memoryStorage());
  let emit: (event: RecognizerEvent) => void = () => undefined;
  const recognizer: Recognizer = { start: vi.fn(), stop: vi.fn(), pause: vi.fn(), resume: vi.fn() };
  const room = fakeRoom();
  const wrapper = ({ children }: { children: ReactNode }) => <AppProviders store={settings}>{children}</AppProviders>;
  const hook = renderHook(
    () =>
      useStationRuntime({
        room, fetchFn: vi.fn(async () => new Response("{}", { status: 500 })) as unknown as typeof fetch, effects: fakeEffects(), privateStore,
        deps: { unlockAudio: async () => null, createWakeLock: () => ({ hold: async () => undefined, release: async () => undefined }) },
        recognizer: (onEvent) => ((emit = onEvent), recognizer),
      }),
    { wrapper },
  );
  const say = (text: string, at: number) => act(() => emit({ type: "final", text, confidence: 1, at }));
  const sent = () => room.sent.flatMap((m) => (m.type === "utterance" ? [m.text] : []));
  return { hook, say, sent };
}
const gated = (inner: PrivateStore): { store: PrivateStore; open: () => void } => {
  let open: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => (open = resolve));
  return { store: { ...inner, getSecret: async () => (await ready, inner.getSecret()) }, open };
};
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
describe("useStationRuntime and the secret word", () => {
  it("sends nothing before the store has answered, then sends the text with the word masked", async () => {
    const inner = createMemoryPrivateStore();
    await inner.putSecret({ has: true, word: "neelam" } satisfies Secret);
    const { store, open } = gated(inner);
    const { hook, say, sent } = setup(store);
    await act(async () => hook.result.current.start());
    say("my word is नीलम and neelam", 100);
    expect(sent()).toEqual([]);
    open();
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    expect(sent().join(" ")).toContain("[WORD]");
    expect(sent().join(" ")).not.toMatch(/neelam/i);
  });
  it("retries once, then says the word could not be loaded and keeps the text on the device", async () => {
    const inner = createMemoryPrivateStore();
    const broken: PrivateStore = {
      ...inner,
      getSecret: async () => {
        throw new PrivateStoreError("failed", "x");
      },
    };
    const { hook, say, sent } = setup(broken);
    await act(async () => hook.result.current.start());
    await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
    say("hello neelam", 100);
    expect(hook.result.current.view.secretUnreadable).toBe(true);
    expect(sent()).toEqual([]);
  });
});
