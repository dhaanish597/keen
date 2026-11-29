import { env, runInDurableObject } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GuardianSeed, RoomMeta } from "../../../src/room/state.ts";
afterEach(() => vi.restoreAllMocks());
const SID = "sess-aaaaaaaaaaa";
const SID2 = "sess-bbbbbbbbbbb";
const TG: GuardianSeed = { gid: "telegram0001", kind: "telegram", chatId: 4242, lang: "en" };
const SE: GuardianSeed = { gid: "seance000001", kind: "seance", chatId: null, lang: "en" };
const meta = (sessionId = SID, expiresAt = Date.now() + 3_600_000): RoomMeta => ({
  sessionId, stationId: "station-aaaaaaaa", nickname: "Amma", mode: "live", lang: "en",
  origin: "https://keen.example", createdAt: Date.now(), expiresAt,
});
let n = 0;
const room = () => env.SESSION_ROOM.getByName(`st:test-${n++}`);
type Client = { ws: WebSocket; messages: Record<string, unknown>[]; closed: number[]; pongs: number };
async function connect(stub: ReturnType<typeof room>, role: "station" | "guardian", gid?: string, sessionId = SID): Promise<Client> {
  const headers: Record<string, string> = { upgrade: "websocket", "x-keen-role": role, "x-keen-session": sessionId, "sec-websocket-protocol": "keen.v1" };
  if (gid) headers["x-keen-gid"] = gid;
  const res = await stub.fetch("https://room.test/ws", { headers });
  expect(res.status).toBe(101);
  const ws = res.webSocket as WebSocket;
  const client: Client = { ws, messages: [], closed: [], pongs: 0 };
  ws.addEventListener("message", (e) => {
    if (e.data === "pong") client.pongs += 1;
    else client.messages.push(JSON.parse(e.data as string));
  });
  ws.addEventListener("close", (e) => { client.closed.push(e.code); });
  ws.accept();
  return client;
}
async function until(check: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`timed out waiting for ${what}`);
}
const ofType = (c: Client, type: string) => c.messages.filter((m) => m.type === type);
const storedKeys = (stub: ReturnType<typeof room>) => runInDurableObject(stub, async (_i, state) => [...(await state.storage.list()).keys()].sort());
describe("SessionRoom (R8.1, R10.4, R10.6, R15.1)", () => {
  it("accepts a station socket with the keen.v1 subprotocol and sends a snapshot", async () => {
    const stub = room();
    await stub.init({ meta: meta(), guardians: [SE] });
    const res = await stub.fetch("https://room.test/ws", { headers: { upgrade: "websocket", "x-keen-role": "station", "x-keen-session": SID } });
    expect(res.status).toBe(101);
    expect(res.headers.get("sec-websocket-protocol")).toBe("keen.v1");
    res.webSocket?.accept();
    const station = await connect(stub, "station");
    await until(() => ofType(station, "snapshot").length === 1, "snapshot");
    expect(ofType(station, "snapshot")[0]).toMatchObject({ notified: false, guardians: [{ gid: SE.gid, channel: "seance", reachable: false }] });
  });
  it("refuses a socket for a session it does not hold, or when it holds none", async () => {
    const stub = room();
    const empty = await stub.fetch("https://room.test/ws", { headers: { upgrade: "websocket", "x-keen-role": "station", "x-keen-session": SID } });
    expect(empty.status).toBe(410);
    await stub.init({ meta: meta(), guardians: [] });
    const other = await stub.fetch("https://room.test/ws", { headers: { upgrade: "websocket", "x-keen-role": "station", "x-keen-session": SID2 } });
    expect(other.status).toBe(410);
    const plain = await stub.fetch("https://room.test/ws");
    expect(plain.status).toBe(426);
  });
  it("answers ping with pong through the auto-response pair", async () => {
    const stub = room();
    await stub.init({ meta: meta(), guardians: [] });
    const station = await connect(stub, "station");
    station.ws.send("ping");
    await until(() => station.pongs === 1, "pong");
  });
  it("relays redacted utterances, verdicts and alerts to a séance guardian, and its ack confirms the alert", async () => {
    const stub = room();
    await stub.init({ meta: meta(), guardians: [SE] });
    const station = await connect(stub, "station");
    const guardian = await connect(stub, "guardian", SE.gid);
    await until(() => ofType(station, "presence").length === 1, "presence joined");
    station.ws.send(JSON.stringify({ type: "utterance", id: "u1", t: 1, text: "my number is 9876543210" }));
    await until(() => ofType(guardian, "utterance").length === 1, "utterance");
    expect(ofType(guardian, "utterance")[0]?.text).toBe("my number is [NUM]");
    station.ws.send(JSON.stringify({ type: "alert", id: "a1", event: "taar", stage: 3 }));
    await until(() => ofType(guardian, "alert").length === 1, "alert");
    const alert = ofType(guardian, "alert")[0] as { alertId: string };
    guardian.ws.send(JSON.stringify({ type: "ack", id: "k1", ref: alert.alertId }));
    await until(() => ofType(station, "guardian_notified").length === 1, "guardian_notified");
    expect(ofType(station, "guardian_notified")[0]).toMatchObject({ alertId: alert.alertId, via: "seance" });
  });
  it("sends the taar to a Telegram guardian after the sockets, and notifies the station on a 200 answer", async () => {
    const calls: { url: string; body: { chat_id: number; text: string; reply_markup: { inline_keyboard: unknown[][] } } }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (!url.startsWith("https://api.telegram.org/bot123456:fake-test-token-not-real/")) throw new Error(`unexpected fetch ${new URL(url).hostname}`);
      calls.push({ url, body: JSON.parse(init?.body as string) });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    });
    const stub = room();
    await stub.init({ meta: meta(), guardians: [TG] });
    const station = await connect(stub, "station");
    station.ws.send(JSON.stringify({ type: "alert", id: "a1", event: "taar", stage: 3 }));
    await until(() => ofType(station, "guardian_notified").length === 1, "guardian_notified via telegram");
    expect(ofType(station, "guardian_notified")[0]).toMatchObject({ via: "telegram" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.endsWith("/sendMessage")).toBe(true);
    expect(calls[0]?.body.chat_id).toBe(4242);
    expect(calls[0]?.body.text).toBe("TAAR. AMMA. STAGE 3 TOLD TO KEEP IT SECRET. JOIN NOW STOP");
    expect(JSON.stringify(calls[0]?.body)).not.toContain("parse_mode");
  });
  it("does not notify the station when Telegram refuses", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ ok: false }), { status: 403 }));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const stub = room();
    await stub.init({ meta: meta(), guardians: [TG] });
    const station = await connect(stub, "station");
    station.ws.send(JSON.stringify({ type: "alert", id: "a1", event: "taar", stage: 3 }));
    await until(() => (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length === 1, "the Telegram request");
    await new Promise((r) => setTimeout(r, 100));
    expect(ofType(station, "guardian_notified")).toEqual([]);
  });
  it("unpairing closes that guardian's socket with 4003 and tells the station", async () => {
    const stub = room();
    await stub.init({ meta: meta(), guardians: [SE] });
    const station = await connect(stub, "station");
    const guardian = await connect(stub, "guardian", SE.gid);
    await stub.removeGuardian(SE.gid);
    await until(() => guardian.closed.length === 1, "guardian close");
    expect(guardian.closed).toEqual([4003]);
    await until(() => ofType(station, "presence").some((m) => m.state === "unpaired"), "presence unpaired");
    expect(await stub.liveFor(SE.gid)).toBeNull();
  });
  it("end() tells everyone, closes every socket and wipes storage and the alarm at once (privacy L10)", async () => {
    const stub = room();
    await stub.init({ meta: meta(), guardians: [SE] });
    const station = await connect(stub, "station");
    const guardian = await connect(stub, "guardian", SE.gid);
    station.ws.send(JSON.stringify({ type: "utterance", id: "u1", t: 1, text: "hello there" }));
    await until(() => ofType(guardian, "utterance").length === 1, "utterance");
    expect(await storedKeys(stub)).toContain("transcript");
    await stub.end();
    await until(() => station.closed.length === 1 && guardian.closed.length === 1, "both sockets closed");
    expect(ofType(station, "session_ended")).toEqual([{ type: "session_ended", reason: "station" }]);
    expect(ofType(guardian, "session_ended")).toEqual([{ type: "session_ended", reason: "station" }]);
    expect(await storedKeys(stub)).toEqual([]);
    expect(await runInDurableObject(stub, (_i, state) => state.storage.getAlarm())).toBeNull();
    expect(await stub.isLive(SID)).toBe(false);
    await stub.end(); // a second call changes nothing and does not throw
  });
  it("isLive is true for the current session only and leaves storage and the alarm alone (seance-view R3.2)", async () => {
    const stub = room();
    expect(await stub.isLive(SID)).toBe(false);
    await stub.init({ meta: meta(), guardians: [SE] });
    const before = await storedKeys(stub);
    expect(await stub.isLive(SID)).toBe(true);
    expect(await stub.isLive(SID2)).toBe(false);
    expect(await storedKeys(stub)).toEqual(before);
  });
  it("a guardian socket gets the séance meta in its snapshot and sees the station's presence (seance-view R3.1)", async () => {
    const stub = room();
    await stub.init({ meta: meta(), guardians: [SE] });
    const guardian = await connect(stub, "guardian", SE.gid);
    await until(() => ofType(guardian, "snapshot").length === 1, "guardian snapshot");
    expect(ofType(guardian, "snapshot")[0]).toMatchObject({ seance: { nickname: "Amma", mode: "live", gid: SE.gid } });
    await until(() => ofType(guardian, "presence").some((m) => m.state === "joined"), "own presence");
  });
  it("the alarm at expiresAt ends the session, closes every socket and wipes storage", async () => {
    const stub = room();
    await stub.init({ meta: meta(SID, Date.now() + 150), guardians: [SE] });
    const station = await connect(stub, "station");
    expect(await storedKeys(stub)).toContain("room");
    // The alarm fires by itself at expiresAt; nothing calls the handler by hand.
    await until(() => station.closed.length === 1, "station close after the alarm");
    expect(station.closed).toEqual([1000]);
    expect(ofType(station, "session_ended")).toEqual([{ type: "session_ended", reason: "expired" }]);
    expect(await storedKeys(stub)).toEqual([]);
    expect(await runInDurableObject(stub, (_i, state) => state.storage.getAlarm())).toBeNull();
  });
  it("end_session from the station ends the call and wipes storage", async () => {
    const stub = room();
    await stub.init({ meta: meta(), guardians: [SE] });
    const station = await connect(stub, "station");
    const guardian = await connect(stub, "guardian", SE.gid);
    station.ws.send(JSON.stringify({ type: "end_session", id: "e1" }));
    await until(() => guardian.closed.length === 1, "guardian close");
    expect(ofType(guardian, "session_ended")).toEqual([{ type: "session_ended", reason: "station" }]);
    expect(await storedKeys(stub)).toEqual([]);
  });
  it("a replacing init closes the old sockets with reason replaced and keeps only the new session", async () => {
    const stub = room();
    await stub.init({ meta: meta(SID), guardians: [SE] });
    const old = await connect(stub, "station");
    await stub.init({ meta: meta(SID2), guardians: [] });
    await until(() => old.closed.length === 1, "old socket close");
    expect(ofType(old, "session_ended")).toEqual([{ type: "session_ended", reason: "replaced" }]);
    const stored = await runInDurableObject(stub, async (_i, state) => (await state.storage.get("room")) as RoomMeta & { meta: RoomMeta });
    expect(stored.meta.sessionId).toBe(SID2);
    const fresh = await connect(stub, "station", undefined, SID2);
    await until(() => ofType(fresh, "snapshot").length === 1, "new snapshot");
  });
  it("keeps alert timing across a guardian reconnect: a second crossing inside 60 s sends no second alert", async () => {
    const stub = room();
    await stub.init({ meta: meta(), guardians: [SE] });
    const station = await connect(stub, "station");
    const guardian = await connect(stub, "guardian", SE.gid);
    station.ws.send(JSON.stringify({ type: "alert", id: "a1", event: "taar", stage: 3 }));
    await until(() => ofType(guardian, "alert").length === 1, "first alert");
    guardian.ws.close(1000);
    await until(() => guardian.closed.length === 1, "the first guardian socket to close");
    const again = await connect(stub, "guardian", SE.gid);
    station.ws.send(JSON.stringify({ type: "alert", id: "a2", event: "taar", stage: 4 }));
    await new Promise((r) => setTimeout(r, 150));
    expect(ofType(again, "alert")).toEqual([]);
  });
});
