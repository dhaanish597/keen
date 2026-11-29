import { SeanceStatusResponseSchema } from "@keen/engine/switchboard";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS } from "../../src/limits/policy.ts";
import { seanceRoutes } from "../../src/routes/seance.ts";
import { type TokenClaims, signToken } from "../../src/signing/tokens.ts";
import { KEY, type Fixture, call, makeFixture } from "../switchboard/helpers/fake-deps.ts";
const SID = "sess-aaaaaaaaaaa";
const STATION = "station-aaaaaaaa";
const GID = "guardian0001";
let fx: Fixture;
const nowS = (): number => Math.floor(fx.clock.now / 1000);
const guardian = (over: Partial<TokenClaims> = {}): TokenClaims =>
  ({ sessionId: SID, stationId: STATION, role: "guardian", gid: GID, exp: nowS() + 3600, ...over });
beforeEach(async () => {
  fx = await makeFixture((app, deps) => app.route("/", seanceRoutes(deps)));
  await fx.rooms.init(`st:${STATION}`, {
    meta: { sessionId: SID, stationId: STATION, nickname: "Amma", mode: "live", lang: "en", origin: "https://keen.example", createdAt: fx.clock.now, expiresAt: fx.clock.now + 3_600_000 },
    guardians: [{ gid: GID, kind: "seance", chatId: null, lang: "en" }],
  });
});
afterEach(() => vi.restoreAllMocks());
const status = (token: string | null, ip = "1.1.1.1"): Promise<Response> =>
  call(fx.app, "GET", "/api/seance/status", { "cf-connecting-ip": ip, ...(token === null ? {} : { authorization: `Bearer ${token}` }) });
describe("GET /api/seance/status (seance-view R3.2)", () => {
  it("answers live for a valid guardian token while the call is on, and does not cache", async () => {
    const res = await status(await signToken(guardian(), KEY));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(SeanceStatusResponseSchema.parse(await res.json())).toEqual({ ok: true, state: "live" });
  });
  it("answers ended once the room holds no such session", async () => {
    const other = guardian({ sessionId: "sess-bbbbbbbbbbb" });
    expect(await (await status(await signToken(other, KEY))).json()).toEqual({ ok: true, state: "ended" });
    const gone = guardian({ stationId: "station-bbbbbbbb" });
    expect(await (await status(await signToken(gone, KEY))).json()).toEqual({ ok: true, state: "ended" });
  });
  it("answers ended for a demo token whose room is empty", async () => {
    const demo = guardian({ stationId: null });
    expect(await (await status(await signToken(demo, KEY))).json()).toEqual({ ok: true, state: "ended" });
  });
  it("answers 401 for no header, a station token, a tampered token and an expired token", async () => {
    const good = await signToken(guardian(), KEY);
    const station = await signToken({ ...guardian(), role: "station", gid: null }, KEY);
    const expired = await signToken(guardian({ exp: nowS() - 1 }), KEY);
    for (const token of [null, station, `${good.slice(0, -2)}xx`, expired, "not-a-token"]) {
      const res = await status(token);
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ ok: false });
    }
  });
  it("rejects a token in the query string", async () => {
    const token = await signToken(guardian(), KEY);
    const res = await call(fx.app, "GET", `/api/seance/status?token=${token}`, { "cf-connecting-ip": "1.1.1.1" });
    expect(res.status).toBe(401);
  });
  it("allows 30 calls per client key per hour, then 429, and other clients are unaffected", async () => {
    const token = await signToken(guardian({ exp: nowS() + 7200 }), KEY);
    expect(LIMITS.seanceStatusPerIpHour).toEqual({ limit: 30, windowMs: 3_600_000 });
    for (let i = 0; i < 30; i += 1) expect((await status(token, "2.2.2.2")).status).toBe(200);
    const blocked = await status(token, "2.2.2.2");
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ ok: false });
    expect((await status(token, "3.3.3.3")).status).toBe(200);
    fx.clock.now += 3_600_000;
    expect((await status(token, "2.2.2.2")).status).toBe(200);
  });
  it("never logs the token", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const token = await signToken(guardian(), KEY);
    await status(token);
    await status(`${token}x`);
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain(token);
  });
});
