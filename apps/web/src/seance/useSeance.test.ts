import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWebSocket } from "../switchboard/fake-websocket.ts";
import { persistKey, resetDemoPersist } from "./core/persist.ts";
import { resetDemoTokens, saveToken, tokenKey } from "./token-store.ts";
import { useSeance, type UseSeanceOptions } from "./useSeance.ts";
const SID = "abcdefghijklmnop";
const TOKEN = "v2.g.fake.token";
const GID = "selfguardian";
const T0 = 1_800_000_000_000;
const snapshot = (mode: "live" | "demo" = "live", stage = 0) => ({
  type: "snapshot", notified: false, utterances: [], seance: { nickname: "Amma", mode, gid: GID, expiresAt: T0 + 3_600_000 },
  guardians: [{ gid: GID, channel: "seance", reachable: true }],
  verdict: stage === 0 ? null : { stage, risk: 80, cutIn: true, keen: stage === 5, explanation: ["explain.none"], signalTypes: [] },
});
let fetchFn: ReturnType<typeof vi.fn>;
let session: Storage;
const ws = (): FakeWebSocket => FakeWebSocket.instances.at(-1) as FakeWebSocket;
function opts(over: Partial<UseSeanceOptions> = {}): UseSeanceOptions {
  return {
    sessionId: SID, token: TOKEN, WebSocketCtor: FakeWebSocket as unknown as typeof WebSocket,
    fetchFn: fetchFn as unknown as typeof fetch, storage: session, now: () => Date.now(), ...over,
  };
}
function setVisibility(value: "visible" | "hidden"): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
  document.dispatchEvent(new Event("visibilitychange"));
}
beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  FakeWebSocket.reset();
  window.sessionStorage.clear();
  session = window.sessionStorage;
  resetDemoTokens(); resetDemoPersist();
  fetchFn = vi.fn(async () => new Response(JSON.stringify({ ok: true, state: "live" }), { status: 200 }));
  window.history.replaceState(null, "", `/seance/${SID}#t=${TOKEN}`);
});
afterEach(() => { cleanup(); vi.useRealTimers(); setVisibility("visible"); });
describe("useSeance connection (seance-view R1.1, R3.3)", () => {
  it("connects as a guardian with the token in the subprotocol, and removes the fragment from the address bar", () => {
    renderHook(() => useSeance(opts()));
    expect(ws().url).toBe(`ws://${window.location.host}/ws/sessions/${SID}?role=guardian`);
    expect(ws().protocols).toEqual(["keen.v1", `keen.token.${TOKEN}`]);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe(`/seance/${SID}`);
  });
  it("without a token in the link it uses the stored one, and with none it shows expired and never connects", () => {
    saveToken(session, SID, "stored.token", T0 + 60_000, false);
    renderHook(() => useSeance(opts({ token: null })));
    expect(ws().protocols).toEqual(["keen.v1", "keen.token.stored.token"]);
    FakeWebSocket.reset();
    window.sessionStorage.clear();
    const { result } = renderHook(() => useSeance(opts({ token: null })));
    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(result.current.state.end).toBe("expired");
  });
  it("keeps a live token in sessionStorage once the snapshot says when it expires, and a demo token out of every storage", () => {
    renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot("live")); });
    expect(JSON.parse(session.getItem(tokenKey(SID)) ?? "null")).toEqual({ token: TOKEN, exp: T0 + 3_600_000 });
    session.clear();
    FakeWebSocket.reset();
    renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot("demo")); });
    expect(session.getItem(tokenKey(SID))).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });
  it("reconnects with the client's backoff and shows the last state meanwhile", () => {
    const { result } = renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot()); ws().receive({ type: "utterance", id: "u1", t: 1, text: "hello" }); });
    act(() => ws().drop(1006));
    expect(result.current.state.conn).toBe("reconnecting");
    expect(result.current.state.lines).toHaveLength(1);
    expect(FakeWebSocket.instances).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
  it("reconnects at once when the page becomes visible again", () => {
    renderHook(() => useSeance(opts()));
    act(() => { ws().open(); });
    act(() => ws().drop(1006));
    setVisibility("hidden");
    act(() => { setVisibility("visible"); });
    expect(FakeWebSocket.instances).toHaveLength(2);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
  it("does nothing on visible while the socket is open", () => {
    renderHook(() => useSeance(opts()));
    act(() => { ws().open(); setVisibility("visible"); });
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});
describe("useSeance status check and end states (R3.5, R9)", () => {
  async function failThrice(): Promise<void> {
    act(() => { ws().open(); });
    for (let i = 0; i < 3; i += 1) {
      act(() => ws().drop(1006));
      act(() => { vi.advanceTimersByTime(20_000); });
    }
    await act(async () => { await Promise.resolve(); });
  }
  it("asks the status route with the token in a Bearer header after 3 failures, once", async () => {
    renderHook(() => useSeance(opts()));
    await failThrice();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/seance/status");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
    expect(url).not.toContain(TOKEN);
  });
  it("a 401 shows expired and clears the token; 'ended' shows ended", async () => {
    fetchFn.mockResolvedValue(new Response(JSON.stringify({ ok: false, error: "x" }), { status: 401 }));
    saveToken(session, SID, TOKEN, T0 + 3_600_000, false);
    const { result } = renderHook(() => useSeance(opts()));
    await failThrice();
    expect(result.current.state.end).toBe("expired");
    expect(session.getItem(tokenKey(SID))).toBeNull();
    FakeWebSocket.reset();
    fetchFn.mockResolvedValue(new Response(JSON.stringify({ ok: true, state: "ended" }), { status: 200 }));
    const second = renderHook(() => useSeance(opts()));
    await failThrice();
    expect(second.result.current.state.end).toBe("ended");
  });
  it("a failed or rate-limited status call changes nothing and the socket keeps retrying", async () => {
    fetchFn.mockResolvedValue(new Response("{}", { status: 429 }));
    const { result } = renderHook(() => useSeance(opts()));
    await failThrice();
    expect(result.current.state.end).toBeNull();
    expect(FakeWebSocket.instances.length).toBeGreaterThan(3);
  });
  it("close code 4003 is unpaired and does not reconnect", () => {
    const { result } = renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot()); });
    act(() => ws().drop(4003));
    expect(result.current.state.end).toBe("unpaired");
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
  it("session_ended clears the lines and the stored token", () => {
    const { result } = renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot()); ws().receive({ type: "utterance", id: "u1", t: 1, text: "hello" }); });
    expect(session.getItem(tokenKey(SID))).not.toBeNull();
    act(() => { ws().receive({ type: "session_ended", reason: "station" }); });
    expect(result.current.state).toMatchObject({ end: "ended", lines: [] });
    expect(session.getItem(tokenKey(SID))).toBeNull();
    expect(session.getItem(persistKey(SID))).toBeNull();
  });
});
describe("useSeance actions (R6.3, R7.2, R4.2)", () => {
  it("acks an alert only after the banner reports it was rendered", () => {
    const { result } = renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot()); ws().receive({ type: "alert", alertId: "al1", stage: 3, labelKey: "stage.3.plain" }); });
    expect(ws().sent.filter((m) => m.includes('"ack"'))).toEqual([]);
    act(() => result.current.bannerRendered("al1"));
    expect(ws().sent.filter((m) => m.includes('"ack"'))).toHaveLength(1);
    act(() => result.current.bannerRendered("al1"));
    expect(ws().sent.filter((m) => m.includes('"ack"'))).toHaveLength(1);
  });
  it("Hang up now sends one request per 10 s and shows seen on the station's ack", () => {
    const { result } = renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot()); });
    act(() => result.current.pressHangup());
    act(() => result.current.pressHangup());
    const requests = ws().sent.filter((m) => m.includes("hangup_request"));
    expect(requests).toHaveLength(1);
    expect(result.current.availability).toBe("wait");
    const id = (JSON.parse(requests[0] as string) as { id: string }).id;
    act(() => { ws().receive({ type: "ack", ref: id }); });
    expect(result.current.state.hangup.status).toBe("seen");
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(result.current.availability).toBe("ready");
  });
  it("cannot send while the socket is not open, and queues nothing", () => {
    const { result } = renderHook(() => useSeance(opts()));
    act(() => result.current.pressHangup());
    act(() => { ws().open(); });
    expect(ws().sent.filter((m) => m.includes("hangup_request"))).toEqual([]);
    expect(result.current.availability).toBe("ready");
  });
  it("is unconfirmed after 10 s without an ack", () => {
    const { result } = renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot()); });
    act(() => result.current.pressHangup());
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(result.current.state.hangup.status).toBe("unconfirmed");
  });
  it("stores only numbers, and a reload keeps the highest stage and the hang-up cooldown", () => {
    const first = renderHook(() => useSeance(opts()));
    act(() => { ws().open(); ws().receive(snapshot("live", 4)); ws().receive({ type: "utterance", id: "u1", t: 1, text: "secret words" }); });
    act(() => first.result.current.pressHangup());
    const stored = session.getItem(persistKey(SID)) ?? "";
    expect(stored).not.toContain("secret");
    expect(JSON.parse(stored)).toMatchObject({ sessionId: SID, displayedStage: 4, hangupLastSentAt: T0 });
    first.unmount();
    FakeWebSocket.reset();
    const again = renderHook(() => useSeance(opts({ token: null })));
    expect(again.result.current.state.displayedStage).toBe(4);
    act(() => { ws().open(); });
    expect(again.result.current.availability).toBe("wait");
  });
  it("tells the host when the keen is raised", () => {
    const onKeen = vi.fn();
    renderHook(() => useSeance(opts({ onKeen })));
    act(() => { ws().open(); ws().receive(snapshot("live", 5)); });
    expect(onKeen).toHaveBeenCalledTimes(1);
  });
  it("closes the socket and stops its timers on unmount", () => {
    const { unmount } = renderHook(() => useSeance(opts()));
    act(() => { ws().open(); });
    unmount();
    expect(ws().closedWith).toBe(1000);
    expect(vi.getTimerCount()).toBe(0);
  });
});
