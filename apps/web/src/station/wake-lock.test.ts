import { describe, expect, it, vi } from "vitest";
import { createWakeLock, type WakeLockEnv } from "./wake-lock.ts";

function fakeEnv(over: Partial<WakeLockEnv> = {}) {
  const sentinels: Array<{ released: boolean; release: ReturnType<typeof vi.fn>; listeners: Set<() => void>; addEventListener: (t: string, l: () => void) => void; removeEventListener: (t: string, l: () => void) => void }> = [];
  const request = vi.fn(async () => {
    const listeners = new Set<() => void>();
    const sentinel = {
      released: false,
      listeners,
      release: vi.fn(async () => {
        sentinel.released = true;
      }),
      addEventListener: (_t: string, l: () => void) => void listeners.add(l),
      removeEventListener: (_t: string, l: () => void) => void listeners.delete(l),
    };
    sentinels.push(sentinel);
    return sentinel;
  });
  const visibility = new Set<() => void>();
  const doc = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: (_t: string, l: () => void) => void visibility.add(l),
    removeEventListener: (_t: string, l: () => void) => void visibility.delete(l),
  };
  const env: WakeLockEnv = { request, document: doc as unknown as Document, ...over };
  const showTab = () => {
    doc.visibilityState = "visible";
    visibility.forEach((l) => l());
  };
  const browserReleases = (index = 0) => {
    const s = sentinels[index]!;
    s.released = true;
    s.listeners.forEach((l) => l());
  };
  return { env, request, sentinels, doc, visibility, showTab, browserReleases };
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("wake lock (live-station 3.1, 3.4)", () => {
  it("requests a screen wake lock when started and reports held", async () => {
    const { env, request } = fakeEnv();
    const onStatus = vi.fn();
    const lock = createWakeLock(env, onStatus);
    await lock.hold();
    expect(request).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith("held");
  });
  it("takes the lock again when the page becomes visible after the browser released it", async () => {
    const { env, request, browserReleases, showTab } = fakeEnv();
    const lock = createWakeLock(env, vi.fn());
    await lock.hold();
    browserReleases();
    showTab();
    await tick();
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("does not ask again while a lock is still held", async () => {
    const { env, request, showTab } = fakeEnv();
    const lock = createWakeLock(env, vi.fn());
    await lock.hold();
    showTab();
    await tick();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("does not ask while the page is hidden", async () => {
    const { env, request, browserReleases, doc, visibility } = fakeEnv();
    const lock = createWakeLock(env, vi.fn());
    await lock.hold();
    browserReleases();
    doc.visibilityState = "hidden";
    visibility.forEach((l) => l());
    await tick();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("release lets go, stops listening for visibility and does not re-acquire afterwards", async () => {
    const { env, request, sentinels, visibility, showTab } = fakeEnv();
    const onStatus = vi.fn();
    const lock = createWakeLock(env, onStatus);
    await lock.hold();
    await lock.release();
    expect(sentinels[0]?.release).toHaveBeenCalled();
    expect(visibility.size).toBe(0);
    showTab();
    await tick();
    expect(request).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith("idle");
  });
  it("reports failed, without throwing, when the browser refuses", async () => {
    const { env } = fakeEnv({ request: vi.fn(async () => Promise.reject(new Error("denied"))) });
    const onStatus = vi.fn();
    await createWakeLock(env, onStatus).hold();
    expect(onStatus).toHaveBeenLastCalledWith("failed");
  });
  it("reports unsupported when the browser has no wake lock", async () => {
    const { env } = fakeEnv({ request: null });
    const onStatus = vi.fn();
    await createWakeLock(env, onStatus).hold();
    expect(onStatus).toHaveBeenLastCalledWith("unsupported");
  });
  it("a release that arrives while a request is pending does not leak a lock", async () => {
    const { env, sentinels } = fakeEnv();
    const lock = createWakeLock(env, vi.fn());
    const holding = lock.hold();
    await lock.release();
    await holding;
    expect(sentinels.every((s) => s.released)).toBe(true);
  });
});
