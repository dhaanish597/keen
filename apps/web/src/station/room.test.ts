import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeWebSocket } from "../switchboard/fake-websocket.ts";
import { STATION_KEY } from "../setup/stations-client.ts";
import { createRoom } from "./room.ts";
const SID = "abcdefghijklmnop";
const live = { ok: true, mode: "live", sessionId: SID, expiresAt: 9e12, stationToken: "tok-station", guardians: [
  { gid: "aaaaaaaaaaaa", channel: "telegram", createdAt: 1 }, { gid: "bbbbbbbbbbbb", channel: "seance", createdAt: 2 },
] };
const storage = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
const withStation = (s: Storage): Storage => (s.setItem(STATION_KEY, JSON.stringify({ stationId: "s".repeat(16), credential: "cred-1", nickname: "Amma", lang: "en" })), s);
const reply = (status: number, json: unknown) => async () => new Response(JSON.stringify(json), { status });
const location = { protocol: "https:", host: "keen.example" };
beforeEach(() => FakeWebSocket.reset());
afterEach(() => FakeWebSocket.reset());
describe("room", () => {
  it("does not connect without a station credential", async () => {
    const room = createRoom({ fetchFn: reply(200, live) as typeof fetch, storage: storage(), location, WebSocketCtor: FakeWebSocket as never });
    expect(await room.open("en")).toBeNull();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
  it("creates a live session with the credential, then opens the socket with the station token", async () => {
    const calls: [string, RequestInit][] = [];
    const fetchFn = (async (url: string, init: RequestInit) => (calls.push([url, init]), new Response(JSON.stringify(live)))) as unknown as typeof fetch;
    const room = createRoom({ fetchFn, storage: withStation(storage()), location, WebSocketCtor: FakeWebSocket as never });
    const opened = await room.open("hi");
    expect(opened).toEqual({ sessionId: SID, token: "tok-station", telegramGuardians: 1 });
    expect(calls[0]?.[0]).toBe("/api/sessions");
    expect((calls[0]?.[1].headers as Record<string, string>).authorization).toBe("Bearer cred-1");
    expect(JSON.parse(calls[0]?.[1].body as string)).toEqual({ mode: "live", lang: "hi" });
    expect(FakeWebSocket.instances[0]?.url).toBe(`wss://keen.example/ws/sessions/${SID}?role=station`);
    expect(FakeWebSocket.instances[0]?.protocols).toEqual(["keen.v1", "keen.token.tok-station"]);
  });
  it("is null when the service refuses or answers something else", async () => {
    for (const fetchFn of [reply(401, { ok: false, error: "no" }), reply(200, { nope: 1 }), async () => { throw new TypeError("offline"); }]) {
      const room = createRoom({ fetchFn: fetchFn as typeof fetch, storage: withStation(storage()), location, WebSocketCtor: FakeWebSocket as never });
      expect(await room.open("en")).toBeNull();
    }
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
  it("sends end_session on close and reports the station token", async () => {
    const room = createRoom({ fetchFn: reply(200, live) as typeof fetch, storage: withStation(storage()), location, WebSocketCtor: FakeWebSocket as never, newId: () => "id1" });
    await room.open("en");
    expect(room.token()).toBe("tok-station");
    FakeWebSocket.instances[0]?.open();
    room.close();
    expect(JSON.parse(FakeWebSocket.instances[0]?.sent[0] ?? "{}")).toEqual({ type: "end_session", id: "id1" });
    expect(FakeWebSocket.instances[0]?.closedWith).toBe(1000);
    expect(room.token()).toBeNull();
  });
});
