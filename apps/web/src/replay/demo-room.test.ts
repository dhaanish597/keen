import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeWebSocket } from "../switchboard/fake-websocket.ts";
import { createDemoRoom } from "./demo-room.ts";

const SID = "abcdefghijklmnop";
const demo = { ok: true, mode: "demo", sessionId: SID, expiresAt: 9e12, stationToken: "tok-demo", demoGuardianUrl: `https://keen.example/seance/${SID}#t=guardian-token` };
const reply = (status: number, json: unknown) => (async () => new Response(JSON.stringify(json), { status })) as unknown as typeof fetch;
const location = { protocol: "https:", host: "keen.example" };
const make = (fetchFn: typeof fetch) => createDemoRoom({ fetchFn, location, WebSocketCtor: FakeWebSocket as never, newId: () => "id1" });

beforeEach(() => FakeWebSocket.reset());
afterEach(() => FakeWebSocket.reset());

describe("demo room", () => {
  it("creates a demo session without a credential, opens the station socket and keeps the family link", async () => {
    const calls: [string, RequestInit][] = [];
    const fetchFn = (async (url: string, init: RequestInit) => (calls.push([url, init]), new Response(JSON.stringify(demo)))) as unknown as typeof fetch;
    const room = make(fetchFn);
    const result = await room.create("hi");
    expect(result).toEqual({ ok: true, session: { sessionId: SID, token: "tok-demo", demoGuardianUrl: demo.demoGuardianUrl } });
    expect(calls[0]?.[0]).toBe("/api/sessions");
    expect(JSON.parse(calls[0]?.[1].body as string)).toEqual({ mode: "demo", lang: "hi" });
    expect((calls[0]?.[1].headers as Record<string, string>).authorization).toBeUndefined();
    expect(FakeWebSocket.instances[0]?.url).toBe(`wss://keen.example/ws/sessions/${SID}?role=station`);
    expect(FakeWebSocket.instances[0]?.protocols).toEqual(["keen.v1", "keen.token.tok-demo"]);
    expect(room.token()).toBe("tok-demo");
  });

  it("hands the same session to the station when it opens, with no Telegram guardians", async () => {
    const room = make(reply(200, demo));
    expect(await room.open("en")).toBeNull();
    await room.create("en");
    expect(await room.open("en")).toEqual({ sessionId: SID, token: "tok-demo", telegramGuardians: 0 });
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("says rate_limited on a 429 and failed on anything else, and opens no socket", async () => {
    expect(await make(reply(429, { ok: false, error: "slow down" })).create("en")).toEqual({ ok: false, reason: "rate_limited" });
    expect(await make(reply(500, { ok: false, error: "x" })).create("en")).toEqual({ ok: false, reason: "failed" });
    expect(await make(reply(200, { nope: 1 })).create("en")).toEqual({ ok: false, reason: "failed" });
    expect(await make(reply(200, { ...demo, mode: "live", guardians: [] })).create("en")).toEqual({ ok: false, reason: "failed" });
    expect(await make((async () => { throw new TypeError("offline"); }) as unknown as typeof fetch).create("en")).toEqual({ ok: false, reason: "failed" });
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("sends end_session on close, forgets the token and the link", async () => {
    const room = make(reply(200, demo));
    await room.create("en");
    FakeWebSocket.instances[0]?.open();
    room.close();
    expect(JSON.parse(FakeWebSocket.instances[0]?.sent[0] ?? "{}")).toEqual({ type: "end_session", id: "id1" });
    expect(FakeWebSocket.instances[0]?.closedWith).toBe(1000);
    expect(room.token()).toBeNull();
    expect(await room.open("en")).toBeNull();
  });

  it("forwards socket events to subscribers and reports the socket status", async () => {
    const room = make(reply(200, demo));
    const seen: string[] = [];
    room.subscribe((event) => seen.push(event.type === "status" ? `status:${event.status}` : event.type));
    await room.create("en");
    expect(room.status()).toBe("connecting");
    FakeWebSocket.instances[0]?.open();
    expect(room.status()).toBe("open");
    expect(seen).toContain("status:open");
  });
});
