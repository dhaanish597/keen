import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWebSocket } from "./fake-websocket.ts";
import { buildWsUrl, createSwitchboardClient, type ClientEvent, type SwitchboardClient } from "./client.ts";
const SID = "abcdefghijklmnop";
let events: ClientEvent[];
function make(role: "station" | "guardian" = "station"): SwitchboardClient {
  const client = createSwitchboardClient({
    url: buildWsUrl({ protocol: "https:", host: "keen.example" }, SID, role), token: "tok123",
    WebSocketCtor: FakeWebSocket as unknown as typeof WebSocket, newId: () => "id1",
  });
  events = [];
  client.subscribe((e) => { events.push(e); });
  return client;
}
const last = (): FakeWebSocket => FakeWebSocket.instances.at(-1) as FakeWebSocket;
const statuses = (): string[] => events.flatMap((e) => (e.type === "status" ? [e.status] : []));
beforeEach(() => { vi.useFakeTimers(); FakeWebSocket.reset(); });
afterEach(() => vi.useRealTimers());
describe("buildWsUrl", () => {
  it("uses wss for https, ws for http and never a token in the URL", () => {
    expect(buildWsUrl({ protocol: "https:", host: "keen.example" }, SID, "guardian")).toBe(`wss://keen.example/ws/sessions/${SID}?role=guardian`);
    expect(buildWsUrl({ protocol: "http:", host: "localhost:5173" }, SID, "station")).toBe(`ws://localhost:5173/ws/sessions/${SID}?role=station`);
  });
});
describe("connection (R8.1, R14.3)", () => {
  it("sends the token in the subprotocol, not in the URL", () => {
    make().connect();
    expect(last().url).toBe(`wss://keen.example/ws/sessions/${SID}?role=station`);
    expect(last().protocols).toEqual(["keen.v1", "keen.token.tok123"]);
    expect(last().url).not.toContain("tok123");
  });
  it("reports connecting, open, and closed on close()", () => {
    const client = make();
    client.connect();
    last().open();
    client.close();
    expect(statuses()).toEqual(["connecting", "open", "closed"]);
    expect(last().closedWith).toBe(1000);
  });
  it("reconnects with a 1, 2, 4, 8 then 15 s backoff, and stops growing at 15 s", () => {
    make().connect();
    const delays: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const before = FakeWebSocket.instances.length;
      last().drop();
      let waited = 0;
      while (FakeWebSocket.instances.length === before && waited < 20_000) { vi.advanceTimersByTime(100); waited += 100; }
      delays.push(waited);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 15_000, 15_000, 15_000]);
  });
  it("resets the backoff after a successful open", () => {
    make().connect();
    last().drop();
    vi.advanceTimersByTime(1000);
    last().drop();
    vi.advanceTimersByTime(2000);
    last().open();
    last().drop();
    const count = FakeWebSocket.instances.length;
    vi.advanceTimersByTime(999);
    expect(FakeWebSocket.instances.length).toBe(count);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances.length).toBe(count + 1);
  });
  it.each([1008, 4001, 4003, 4010])("does not reconnect after close code %i", (code) => {
    make().connect();
    last().open();
    last().drop(code);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(statuses().at(-1)).toBe("closed");
  });
  it("does not reconnect after session_ended or close()", () => {
    const client = make();
    client.connect();
    last().open();
    last().receive({ type: "session_ended", reason: "station" });
    last().drop(1000);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(events.some((e) => e.type === "ended")).toBe(true);
    const other = make();
    other.connect();
    other.close();
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
  it("pings every 25 s while open", () => {
    make().connect();
    last().open();
    vi.advanceTimersByTime(25_000);
    expect(last().sent).toEqual(["ping"]);
    vi.advanceTimersByTime(25_000);
    expect(last().sent).toEqual(["ping", "ping"]);
  });
});
describe("messages (R9.5, R13, R14)", () => {
  it("parses server messages with the schema, ignores pong, junk and unknown shapes", () => {
    make().connect();
    last().open();
    last().receive("pong");
    last().receive("{not json");
    last().receive({ type: "nope" });
    last().receive({ type: "presence", gid: "abcdefghijkl", channel: "seance", state: "joined" });
    expect(events.filter((e) => e.type === "message").map((e) => (e as { message: { type: string } }).message.type)).toEqual(["presence"]);
  });
  it("turns the first guardian_notified into notified state and a notified event", () => {
    const client = make();
    client.connect();
    last().open();
    expect(client.getState().notified).toBe(false);
    last().receive({ type: "guardian_notified", alertId: "al1", via: "telegram", at: 5 });
    expect(client.getState().notified).toBe(true);
    expect(events.filter((e) => e.type === "notified")).toEqual([{ type: "notified", via: "telegram", alertId: "al1" }]);
  });
  it("keeps notified across a reconnect, and takes it from a snapshot", () => {
    const client = make();
    client.connect();
    last().open();
    last().receive({ type: "guardian_notified", alertId: "al1", via: "seance", at: 5 });
    last().drop();
    vi.advanceTimersByTime(1000);
    last().open();
    expect(client.getState().notified).toBe(true);
    const fresh = make();
    fresh.connect();
    last().open();
    last().receive({ type: "snapshot", verdict: null, notified: true, utterances: [], guardians: [] });
    expect(fresh.getState().notified).toBe(true);
  });
  it("L3 · emits notified once for a snapshot that says notified, so a station that missed guardian_notified still learns it", () => {
    const client = make();
    client.connect();
    last().open();
    last().receive({ type: "snapshot", verdict: null, notified: true, utterances: [], guardians: [] });
    expect(client.getState().notified).toBe(true);
    expect(events.filter((e) => e.type === "notified")).toEqual([{ type: "notified", via: "snapshot", alertId: null }]);
    last().receive({ type: "guardian_notified", alertId: "al2", via: "telegram", at: 9 });
    last().receive({ type: "snapshot", verdict: null, notified: true, utterances: [], guardians: [] });
    expect(events.filter((e) => e.type === "notified")).toHaveLength(1);
  });
  it("L3 · a snapshot that says not notified emits nothing", () => {
    const client = make();
    client.connect();
    last().open();
    last().receive({ type: "snapshot", verdict: null, notified: false, utterances: [], guardians: [] });
    expect(client.getState().notified).toBe(false);
    expect(events.filter((e) => e.type === "notified")).toEqual([]);
  });
  it("emits hangup_request, and ack() sends an ack with that reference", () => {
    const client = make();
    client.connect();
    last().open();
    last().receive({ type: "hangup_request", id: "h1" });
    expect(events.filter((e) => e.type === "hangup_request")).toEqual([{ type: "hangup_request", id: "h1" }]);
    expect(client.ack("h1")).toBe(true);
    expect(JSON.parse(last().sent[0] as string)).toEqual({ type: "ack", id: "id1", ref: "h1" });
  });
  it("send() writes JSON when open and answers false when not", () => {
    const client = make();
    expect(client.send({ type: "end_session", id: "e1" })).toBe(false);
    client.connect();
    expect(client.send({ type: "end_session", id: "e1" })).toBe(false);
    last().open();
    expect(client.send({ type: "end_session", id: "e1" })).toBe(true);
    expect(JSON.parse(last().sent[0] as string)).toEqual({ type: "end_session", id: "e1" });
  });
  it("tracks which guardians are reachable from the snapshot and presence", () => {
    const client = make();
    client.connect();
    last().open();
    expect(client.anyReachable()).toBe(false);
    last().receive({ type: "snapshot", verdict: null, notified: false, utterances: [], guardians: [
      { gid: "tg0000000001", channel: "telegram", reachable: true }, { gid: "se0000000002", channel: "seance", reachable: false }] });
    expect(client.anyReachable()).toBe(true);
    last().receive({ type: "presence", gid: "tg0000000001", channel: "telegram", state: "unpaired" });
    expect(client.anyReachable()).toBe(false);
    last().receive({ type: "presence", gid: "se0000000002", channel: "seance", state: "joined" });
    expect(client.anyReachable()).toBe(true);
    last().receive({ type: "presence", gid: "se0000000002", channel: "seance", state: "left" });
    expect(client.anyReachable()).toBe(false);
    last().receive({ type: "presence", gid: "tg0000000003", channel: "telegram", state: "paired" });
    expect(client.anyReachable()).toBe(true);
  });
  it("stops listening after unsubscribe", () => {
    const client = make();
    const seen: ClientEvent[] = [];
    const stop = client.subscribe((e) => { seen.push(e); });
    stop();
    client.connect();
    expect(seen).toEqual([]);
  });
});

describe("close codes on status events (seance-view R9.4)", () => {
  const codes = (): (number | undefined)[] => events.flatMap((e) => (e.type === "status" ? [e.code] : []));
  it("a dropped socket reports its code with reconnecting, a final close reports it with closed", () => {
    const client = make("guardian");
    client.connect();
    last().open();
    last().drop(1006);
    expect(events.at(-1)).toEqual({ type: "status", status: "reconnecting", code: 1006 });
    vi.advanceTimersByTime(1000);
    last().open();
    last().drop(4003);
    expect(events.at(-1)).toEqual({ type: "status", status: "closed", code: 4003 });
    expect(codes().filter((c) => c !== undefined)).toEqual([1006, 4003]);
  });
  it("connecting, open and a close() the page asked for carry no code", () => {
    const client = make("guardian");
    client.connect();
    last().open();
    client.close();
    expect(codes()).toEqual([undefined, undefined, undefined]);
  });
});

describe("a replaced socket (seance-view R3.3, reconnect when visible)", () => {
  it("close() then connect() opens one new socket and ignores the old socket's late close", () => {
    const client = make("guardian");
    client.connect();
    const old = last();
    old.open();
    client.close();
    client.connect();
    const fresh = last();
    expect(fresh).not.toBe(old);
    old.drop(1000);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    fresh.open();
    expect(client.getState().status).toBe("open");
  });
});
