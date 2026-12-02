// The pair step asks for the paired list while its code is live and the page is visible
// (bugfix-android-device, bug 3). The code itself is fetched once.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUARDIAN_POLL_MS } from "./guardian-poll.ts";
import type { StoredStation } from "./stations-client.ts";
import { usePairing } from "./usePairing.ts";

const STATION: StoredStation = { stationId: "s".repeat(16), credential: "cred-1", nickname: "Amma", lang: "en" };
const guardian = (gid: string) => ({ gid, channel: "telegram" as const, createdAt: Date.UTC(2026, 11, 2) });
const FAR = Date.now() + 10 * 60_000;

type World = { guardians: ReturnType<typeof guardian>[]; codeCalls: number; listCalls: number; stall: boolean; expiresAt: number };
function world(over: Partial<World> = {}): World & { fetchFn: typeof fetch } {
  const w: World = { guardians: [], codeCalls: 0, listCalls: 0, stall: false, expiresAt: FAR, ...over };
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (url.endsWith("/pairing-codes")) {
      w.codeCalls += 1;
      return new Response(JSON.stringify({ ok: true, code: "c1", pairUrl: "https://keen.test/pair#c=c1", telegramUrl: "https://t.me/KeenOperatorBot?start=c1", expiresAt: w.expiresAt }));
    }
    if ((init?.method ?? "GET") === "GET") {
      w.listCalls += 1;
      if (w.stall && w.listCalls > 1) return new Promise<Response>(() => undefined);
      return new Response(JSON.stringify({ ok: true, stationId: STATION.stationId, nickname: "Amma", lang: "en", guardians: w.guardians }));
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return Object.assign(w, { fetchFn });
}

function setVisibility(value: "visible" | "hidden"): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
  document.dispatchEvent(new Event("visibilitychange"));
}
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  setVisibility("visible");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("usePairing refreshes the paired list", () => {
  it("every 5 s while the code is live and the page is visible, and fetches the code once", async () => {
    const w = world();
    renderHook(() => usePairing(w.fetchFn, STATION, Date.now));
    await settle();
    expect([w.codeCalls, w.listCalls]).toEqual([1, 1]);
    await settle(GUARDIAN_POLL_MS - 1);
    expect(w.listCalls).toBe(1);
    await settle(1);
    expect(w.listCalls).toBe(2);
    await settle(2 * GUARDIAN_POLL_MS);
    expect([w.codeCalls, w.listCalls]).toEqual([1, 4]);
    expect(GUARDIAN_POLL_MS).toBe(5_000);
  });

  it("shows a guardian who paired after the code was shown, and counts the arrival once", async () => {
    const w = world();
    const { result } = renderHook(() => usePairing(w.fetchFn, STATION, Date.now));
    await settle();
    expect(result.current.state.guardians).toEqual([]);
    expect(result.current.state.arrived).toBe(0);
    w.guardians = [guardian("aaaaaaaaaaaa")];
    await settle(GUARDIAN_POLL_MS);
    expect(result.current.state.guardians).toHaveLength(1);
    expect(result.current.state.arrived).toBe(1);
    await settle(3 * GUARDIAN_POLL_MS);
    expect(result.current.state.arrived).toBe(1);
    w.guardians = [...w.guardians, guardian("bbbbbbbbbbbb")];
    await settle(GUARDIAN_POLL_MS);
    expect(result.current.state.arrived).toBe(2);
  });

  it("does not count guardians who were already paired when the step opened, or an unpair", async () => {
    const w = world({ guardians: [guardian("aaaaaaaaaaaa")] });
    const { result } = renderHook(() => usePairing(w.fetchFn, STATION, Date.now));
    await settle(GUARDIAN_POLL_MS);
    expect(result.current.state.arrived).toBe(0);
    w.guardians = [];
    await settle(GUARDIAN_POLL_MS);
    expect(result.current.state.guardians).toEqual([]);
    expect(result.current.state.arrived).toBe(0);
  });

  it("stops when the code expires", async () => {
    const w = world({ expiresAt: Date.now() + 12_000 });
    const { result } = renderHook(() => usePairing(w.fetchFn, STATION, Date.now));
    await settle(12_000);
    expect(result.current.state.expired).toBe(true);
    const before = w.listCalls;
    await settle(60_000);
    expect(w.listCalls).toBe(before);
    expect(w.codeCalls).toBe(1);
  });

  it("stops when the step closes", async () => {
    const w = world();
    const { unmount } = renderHook(() => usePairing(w.fetchFn, STATION, Date.now));
    await settle(GUARDIAN_POLL_MS);
    unmount();
    const before = w.listCalls;
    await settle(60_000);
    expect(w.listCalls).toBe(before);
  });

  it("stops while the page is hidden, and refreshes once the moment it is visible again", async () => {
    const w = world();
    renderHook(() => usePairing(w.fetchFn, STATION, Date.now));
    await settle();
    setVisibility("hidden");
    const hiddenAt = w.listCalls;
    await settle(60_000);
    expect(w.listCalls).toBe(hiddenAt);
    setVisibility("visible");
    await settle();
    expect(w.listCalls).toBe(hiddenAt + 1);
    await settle(GUARDIAN_POLL_MS);
    expect(w.listCalls).toBe(hiddenAt + 2);
    expect(w.codeCalls).toBe(1);
  });

  it("does not start while the page is hidden at the start", async () => {
    setVisibility("hidden");
    const w = world();
    renderHook(() => usePairing(w.fetchFn, STATION, Date.now));
    await settle(60_000);
    expect(w.listCalls).toBe(1);
  });

  it("does not stack requests while one is still waiting", async () => {
    const w = world({ stall: true });
    renderHook(() => usePairing(w.fetchFn, STATION, Date.now));
    await settle();
    await settle(60_000);
    expect(w.listCalls).toBe(2);
  });

  it("makes no calls without a station", async () => {
    const w = world();
    renderHook(() => usePairing(w.fetchFn, null, Date.now));
    await settle(60_000);
    expect([w.codeCalls, w.listCalls]).toEqual([0, 0]);
  });
});
