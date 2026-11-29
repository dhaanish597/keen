import { describe, expect, it, vi } from "vitest";
import { PrivateStoreError, createMemoryPrivateStore, type PrivateStore } from "../private/store.ts";
import { loadSecretInto, readSecretState, watchSecret } from "./secret-loader.ts";
const unreadable = (times: number, inner: PrivateStore): PrivateStore => {
  let left = times;
  return {
    ...inner,
    getSecret: async () => {
      if (left > 0) {
        left -= 1;
        throw new PrivateStoreError("failed", "x");
      }
      return inner.getSecret();
    },
  };
};
const noWait = async (): Promise<void> => undefined;
describe("readSecretState", () => {
  it("returns none, ready with every spelling, or none for a word that was not typed", async () => {
    const store = createMemoryPrivateStore();
    expect(await readSecretState(store, noWait)).toEqual({ kind: "none" });
    await store.putSecret({ has: true, word: "neelam", hindi: "नीलम", tamil: null });
    expect(await readSecretState(store, noWait)).toEqual({ kind: "ready", spellings: ["neelam", "नीलम"] });
    await store.putSecret({ has: true, word: null });
    expect(await readSecretState(store, noWait)).toEqual({ kind: "none" });
  });
  it("retries once, and succeeds when the second read works", async () => {
    const store = createMemoryPrivateStore();
    await store.putSecret({ has: true, word: "neelam" });
    const wait = vi.fn(noWait);
    expect(await readSecretState(unreadable(1, store), wait)).toEqual({ kind: "ready", spellings: ["neelam"] });
    expect(wait).toHaveBeenCalledTimes(1);
  });
  it("is unreadable after two failures, never none", async () => {
    expect(await readSecretState(unreadable(2, createMemoryPrivateStore()), noWait)).toEqual({ kind: "unreadable" });
  });
});
describe("loadSecretInto and watchSecret", () => {
  it("hands the state to the runtime", async () => {
    const setSecret = vi.fn();
    await loadSecretInto({ setSecret }, unreadable(2, createMemoryPrivateStore()), { wait: noWait });
    expect(setSecret).toHaveBeenCalledWith({ kind: "unreadable" });
  });
  it("keeps trying while unreadable, and stops when cancelled", async () => {
    vi.useFakeTimers();
    const store = createMemoryPrivateStore();
    await store.putSecret({ has: true, word: "neelam" });
    const setSecret = vi.fn();
    const stop = watchSecret({ setSecret }, unreadable(2, store), { wait: noWait, everyMs: 15_000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(setSecret).toHaveBeenLastCalledWith({ kind: "unreadable" });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(setSecret).toHaveBeenLastCalledWith({ kind: "ready", spellings: ["neelam"] });
    const calls = setSecret.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(setSecret.mock.calls.length).toBe(calls);
    stop();
    vi.useRealTimers();
  });
});
