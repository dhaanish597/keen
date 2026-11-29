import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardianKeyName, saveGuardian, type StoredGuardian } from "../switchboard/guardian-store.ts";
import { useStandby } from "./useStandby.ts";
const T0 = 1_800_000_000_000;
const key = (n: number): StoredGuardian => ({
  stationId: `station${String(n).padStart(9, "0")}`, gid: `gid${String(n).padStart(9, "0")}`,
  guardianKey: `v1.gk.station${String(n).padStart(9, "0")}.gid${String(n).padStart(9, "0")}.mac`, nickname: `Amma${n}`, lang: "en",
});
const answer = (kind: "idle" | "live" | "401", n = 0) => kind === "401" ? new Response("{}", { status: 401 })
  : new Response(JSON.stringify(kind === "idle" ? { ok: true, live: false } : { ok: true, live: true, sessionId: `session${String(n).padStart(9, "0")}`, guardianToken: `tok${n}`, expiresAt: T0 + 3_600_000 }));
function setVisible(visible: boolean): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (visible ? "visible" : "hidden") });
  document.dispatchEvent(new Event("visibilitychange"));
}
let storage: Storage;
beforeEach(() => { vi.useFakeTimers({ now: T0 }); window.localStorage.clear(); storage = window.localStorage; setVisible(true); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
describe("useStandby (seance-view R2.1, R2.4)", () => {
  it("lists the stored keys, at most three", () => {
    for (let n = 1; n <= 4; n += 1) saveGuardian(storage, key(n));
    const { result } = renderHook(() => useStandby({ storage, fetchFn: vi.fn(async () => answer("idle")) as unknown as typeof fetch }));
    expect(result.current.keys).toHaveLength(3);
  });
  it("polls each key at once and then at most every 20 s, never while hidden", async () => {
    saveGuardian(storage, key(1));
    const fetchFn = vi.fn(async () => answer("idle"));
    renderHook(() => useStandby({ storage, fetchFn: fetchFn as unknown as typeof fetch }));
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(19_000); });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    act(() => setVisible(false));
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    act(() => setVisible(true));
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });
  it("one live call is offered once; the page joins it", async () => {
    saveGuardian(storage, key(1));
    const { result } = renderHook(() => useStandby({ storage, fetchFn: vi.fn(async () => answer("live", 1)) as unknown as typeof fetch }));
    await flush();
    expect(result.current.live).toEqual([{ stationId: key(1).stationId, nickname: "Amma1", sessionId: "session000000001", token: "tok1", expiresAt: T0 + 3_600_000 }]);
  });
  it("two live calls are both offered, so the guardian can choose", async () => {
    saveGuardian(storage, key(1)); saveGuardian(storage, key(2));
    const fetchFn = vi.fn(async (_u: string, init: RequestInit) => answer("live", String((init.headers as Record<string, string>).authorization).includes("station000000002") ? 2 : 1));
    const { result } = renderHook(() => useStandby({ storage, fetchFn: fetchFn as unknown as typeof fetch }));
    await flush();
    expect(result.current.live.map((l) => l.nickname).sort()).toEqual(["Amma1", "Amma2"]);
  });
  it("a 401 deletes that key and reports unpaired", async () => {
    saveGuardian(storage, key(1)); saveGuardian(storage, key(2));
    const fetchFn = vi.fn(async (_u: string, init: RequestInit) => String((init.headers as Record<string, string>).authorization).includes("station000000001") ? answer("401") : answer("idle"));
    const { result } = renderHook(() => useStandby({ storage, fetchFn: fetchFn as unknown as typeof fetch }));
    await flush();
    expect(result.current.unpaired).toBe(true);
    expect(storage.getItem(guardianKeyName(key(1).stationId))).toBeNull();
    expect(storage.getItem(guardianKeyName(key(2).stationId))).not.toBeNull();
    expect(result.current.keys.map((k) => k.nickname)).toEqual(["Amma2"]);
  });
  it("makes no request with no keys, and stops polling on unmount", async () => {
    const fetchFn = vi.fn(async () => answer("idle"));
    const none = renderHook(() => useStandby({ storage, fetchFn: fetchFn as unknown as typeof fetch }));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(fetchFn).not.toHaveBeenCalled();
    none.unmount();
    saveGuardian(storage, key(1));
    const some = renderHook(() => useStandby({ storage, fetchFn: fetchFn as unknown as typeof fetch }));
    await flush();
    const calls = fetchFn.mock.calls.length;
    some.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(fetchFn.mock.calls.length).toBe(calls);
    expect(vi.getTimerCount()).toBe(0);
  });
});
