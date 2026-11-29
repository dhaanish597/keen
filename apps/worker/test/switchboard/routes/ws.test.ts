import { beforeEach, describe, expect, it } from "vitest";
import { wsRoutes } from "../../../src/routes/ws.ts";
import { type TokenClaims, signToken } from "../../../src/signing/tokens.ts";
import { KEY, type Fixture, makeFixture } from "../helpers/fake-deps.ts";
const SID = "sess-aaaaaaaaaaa";
const STATION = "station-aaaaaaaa";
const GID = "guardian0001";
let fx: Fixture;
const nowS = (): number => Math.floor(fx.clock.now / 1000);
beforeEach(async () => {
  fx = await makeFixture((app, deps) => app.route("/", wsRoutes(deps)));
  await fx.rooms.init(`st:${STATION}`, {
    meta: { sessionId: SID, stationId: STATION, nickname: "Amma", mode: "live", lang: "en", origin: "https://keen.example", createdAt: fx.clock.now, expiresAt: fx.clock.now + 3_600_000 },
    guardians: [{ gid: GID, kind: "seance", chatId: null, lang: "en" }],
  });
});
const station: TokenClaims = { sessionId: SID, stationId: STATION, role: "station", gid: null, exp: 1_800_003_600 };
const guardian: TokenClaims = { ...station, role: "guardian", gid: GID };
type Opts = { url?: string; origin?: string | null; token?: string | null; protocols?: string; upgrade?: boolean };
async function connect(claims: TokenClaims | null, role: string, opts: Opts = {}): Promise<Response> {
  const token = opts.token !== undefined ? opts.token : claims === null ? null : await signToken(claims, KEY);
  const headers: Record<string, string> = {};
  if (opts.upgrade !== false) headers.upgrade = "websocket";
  if (opts.origin !== null) headers.origin = opts.origin ?? "https://keen.example";
  const protocols = opts.protocols ?? (token === null ? "keen.v1" : `keen.v1, keen.token.${token}`);
  headers["sec-websocket-protocol"] = protocols;
  return fx.app.request(opts.url ?? `https://keen.example/ws/sessions/${SID}?role=${role}`, { headers });
}
describe("GET /ws/sessions/:id (R8.1 to R8.3)", () => {
  it("forwards a valid station upgrade to the station's room with verified claims, and echoes keen.v1", async () => {
    const res = await connect(station, "station");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-room")).toBe(`st:${STATION}`);
    expect(res.headers.get("sec-websocket-protocol")).toBe("keen.v1");
    const forwarded = fx.rooms.upgrades[0];
    expect(forwarded?.headers["x-keen-role"]).toBe("station");
    expect(forwarded?.headers["x-keen-session"]).toBe(SID);
    expect(forwarded?.url).not.toContain("token");
  });
  it("routes a guardian by its token's room and passes the gid", async () => {
    const res = await connect(guardian, "guardian");
    expect(res.status).toBe(200);
    expect(fx.rooms.upgrades[0]?.headers["x-keen-gid"]).toBe(GID);
  });
  it("routes a demo token to the demo room", async () => {
    const demoSid = "demo-session-aaa";
    await fx.rooms.init(`demo:${demoSid}`, { meta: { sessionId: demoSid, stationId: null, nickname: "Demo", mode: "demo", lang: "en", origin: "https://keen.example", createdAt: 0, expiresAt: fx.clock.now + 60_000 }, guardians: [{ gid: GID, kind: "demo", chatId: null, lang: "en" }] });
    const claims: TokenClaims = { sessionId: demoSid, stationId: null, role: "guardian", gid: GID, exp: 1_800_003_600 };
    const res = await connect(claims, "guardian", { url: `https://keen.example/ws/sessions/${demoSid}?role=guardian` });
    expect(res.headers.get("x-room")).toBe(`demo:${demoSid}`);
  });
  it("overwrites claim headers a client tries to send", async () => {
    const res = await fx.app.request(`https://keen.example/ws/sessions/${SID}?role=station`, {
      headers: { upgrade: "websocket", origin: "https://keen.example", "x-keen-role": "guardian", "x-keen-gid": "evil", "sec-websocket-protocol": `keen.v1, keen.token.${await signToken(station, KEY)}` },
    });
    expect(res.status).toBe(200);
    expect(fx.rooms.upgrades[0]?.headers["x-keen-role"]).toBe("station");
    expect(fx.rooms.upgrades[0]?.headers["x-keen-gid"]).toBeUndefined();
  });
  it("answers 426 for a request that is not an upgrade", async () => {
    expect((await connect(station, "station", { upgrade: false })).status).toBe(426);
  });
});
describe("Origin rules (R8.2, R8.3)", () => {
  it.each([null, "https://evil.example", "https://keen.example.evil.com", "http://keen.example", "null", "not a url", "https://keen.example:8443"])(
    "answers 403 for origin %s", async (origin) => {
      expect((await connect(station, "station", { origin })).status).toBe(403);
      expect(fx.rooms.upgrades).toEqual([]);
    });
  it("allows a localhost origin on a local host, on any port, and not on a public host", async () => {
    const local = (origin: string) => connect(station, "station", { url: `http://localhost:8787/ws/sessions/${SID}?role=station`, origin });
    expect((await local("http://localhost:5173")).status).toBe(200);
    expect((await local("http://127.0.0.1:5173")).status).toBe(200);
    expect((await local("http://localhost.evil.com")).status).toBe(403);
    expect((await local("https://keen.example")).status).toBe(403);
    expect((await connect(station, "station", { origin: "http://localhost:5173" })).status).toBe(403);
  });
  it("checks the origin before the token: a bad origin with a bad token is 403", async () => {
    expect((await connect(null, "station", { origin: "https://evil.example", token: "junk" })).status).toBe(403);
  });
});
describe("token rules (R8.1, R8.3)", () => {
  it("answers 401 for no token, a junk token, a tampered token and a token in the query string", async () => {
    expect((await connect(null, "station", { token: null })).status).toBe(401);
    expect((await connect(null, "station", { token: "junk" })).status).toBe(401);
    expect((await connect(station, "station", { token: `${await signToken(station, KEY)}x` })).status).toBe(401);
    const queried = await fx.app.request(`https://keen.example/ws/sessions/${SID}?role=station&t=${await signToken(station, KEY)}`, { headers: { upgrade: "websocket", origin: "https://keen.example" } });
    expect(queried.status).toBe(401);
  });
  it("answers 401 for the keen.v1 subprotocol missing, an expired token, another session, a role mismatch and a bad role", async () => {
    expect((await connect(station, "station", { protocols: `keen.token.${await signToken(station, KEY)}` })).status).toBe(401);
    expect((await connect({ ...station, exp: nowS() - 1 }, "station")).status).toBe(401);
    expect((await connect(station, "station", { url: `https://keen.example/ws/sessions/other-session-00?role=station` })).status).toBe(401);
    expect((await connect(station, "guardian")).status).toBe(401);
    expect((await connect(guardian, "station")).status).toBe(401);
    expect((await connect(station, "owner")).status).toBe(401);
    expect((await connect(station, "")).status).toBe(401);
  });
  it("answers 400 for a malformed :id after the Origin check, before any token work (S6)", async () => {
    for (const id of ["x", "%27%20OR%201%3D1", "a".repeat(200), "sess-aaaaaaaaaaa%00"]) {
      const res = await connect(station, "station", { url: `https://keen.example/ws/sessions/${id}?role=station` });
      expect(res.status, id).toBe(400);
      expect(await res.json(), id).toEqual({ ok: false, error: expect.any(String) });
    }
    expect((await connect(station, "station", { url: "https://keen.example/ws/sessions/x?role=station", origin: "https://evil.example" })).status).toBe(403);
  });
  it("answers 410 when the session has ended or been replaced, after the token passes", async () => {
    await fx.rooms.init(`st:${STATION}`, { meta: { sessionId: "sess-bbbbbbbbbbb", stationId: STATION, nickname: "Amma", mode: "live", lang: "en", origin: "https://keen.example", createdAt: 0, expiresAt: fx.clock.now + 1000 }, guardians: [] });
    expect((await connect(station, "station")).status).toBe(410);
    const empty = await connect({ ...station, stationId: "station-bbbbbbbb" }, "station");
    expect(empty.status).toBe(410);
  });
});
