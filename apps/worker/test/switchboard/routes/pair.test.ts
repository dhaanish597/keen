import { beforeEach, describe, expect, it } from "vitest";
import { GuardianLiveResponseSchema, PairResponseSchema, PairingCodeResponseSchema, StationCreateResponseSchema } from "@keen/engine/switchboard";
import { guardianRoutes } from "../../../src/routes/guardian.ts";
import { pairRoutes } from "../../../src/routes/pair.ts";
import { stationRoutes } from "../../../src/routes/stations.ts";
import { signGuardianKey, verifyGuardianKey } from "../../../src/signing/credentials.ts";
import { PAIRING_TTL_S, issuePairingCode } from "../../../src/signing/pairing-code.ts";
import { verifyToken } from "../../../src/signing/tokens.ts";
import { liveRoom } from "../../../src/stations/service.ts";
import { KEY, type Fixture, call, makeFixture, post } from "../helpers/fake-deps.ts";
let fx: Fixture;
beforeEach(async () => {
  fx = await makeFixture((app, deps) => {
    app.route("/", stationRoutes(deps));
    app.route("/", pairRoutes(deps));
    app.route("/", guardianRoutes(deps));
  });
});
async function station() {
  const body = StationCreateResponseSchema.parse(await (await post(fx.app, "/api/stations", { nickname: "Amma", lang: "en" }, { "cf-connecting-ip": "5.5.5.5" })).json());
  return { id: body.stationId, auth: { authorization: `Bearer ${body.stationCredential}` } };
}
async function newCode(auth: Record<string, string>): Promise<string> {
  const res = await fx.app.request("https://keen.example/api/stations/me/pairing-codes", { method: "POST", headers: auth });
  return PairingCodeResponseSchema.parse(await res.json()).code;
}
const redeem = (code: string, ip = "7.7.7.7") => post(fx.app, "/api/pair", { code, lang: "ta" }, { "cf-connecting-ip": ip });
describe("POST /api/pair (R5.2, R5.4, R3.5)", () => {
  it("adds a séance guardian and answers gid, a verifiable guardian key and the nickname", async () => {
    const { id, auth } = await station();
    const res = await redeem(await newCode(auth));
    expect(res.status).toBe(200);
    const body = PairResponseSchema.parse(await res.json());
    expect(body.nickname).toBe("Amma");
    expect(await verifyGuardianKey(body.guardianKey, KEY)).toEqual({ stationId: id, gid: body.gid });
    expect(await fx.deps.repo.findGuardian(body.gid)).toMatchObject({ channel: "seance", chatId: null, lang: "ta", stationId: id });
  });
  it("answers 'used' for a second redemption and 'expired' for forged, expired and unknown codes", async () => {
    const { id, auth } = await station();
    const code = await newCode(auth);
    expect((await redeem(code)).status).toBe(200);
    const again = await redeem(code);
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ ok: false, error: expect.stringContaining("already used") });
    const forged = await redeem(`${code.slice(0, 55)}${code.endsWith("a") ? "b" : "a"}`);
    expect(forged.status).toBe(410);
    const nowS = Math.floor(fx.clock.now / 1000);
    const orphan = await issuePairingCode({ stationId: id, nonce: "unknownnon", exp: nowS + 60 }, KEY);
    expect((await redeem(orphan)).status).toBe(410);
    fx.clock.now += (PAIRING_TTL_S + 1) * 1000;
    const stale = await newCodeAt(auth, -(PAIRING_TTL_S + 5));
    expect((await redeem(stale)).status).toBe(410);
    expect((await redeem("short")).status).toBe(410);
  });
  it("answers 'full' at 5 guardians and leaves the code usable", async () => {
    const { auth } = await station();
    for (let i = 0; i < 5; i += 1) expect((await redeem(await newCode(auth), `10.0.0.${i}`)).status).toBe(200);
    const code = await newCode(auth);
    const res = await redeem(code, "10.0.1.1");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: expect.stringContaining("all the family") });
    expect(fx.raw.prepare("SELECT COUNT(*) AS n FROM pairing_codes WHERE used_at IS NULL").get()).toEqual({ n: 1 });
  });
  it("answers 415 and 400 for bad requests", async () => {
    expect((await fx.app.request("/api/pair", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" })).status).toBe(415);
    expect((await post(fx.app, "/api/pair", { code: "has space", lang: "en" })).status).toBe(400);
    expect((await post(fx.app, "/api/pair", { code: "abc", lang: "fr" })).status).toBe(400);
  });
  it("answers 429 on the 21st redemption attempt from one client in an hour", async () => {
    for (let i = 0; i < 20; i += 1) await redeem("S".repeat(56), "3.3.3.3");
    expect((await redeem("S".repeat(56), "3.3.3.3")).status).toBe(429);
    expect((await redeem("S".repeat(56), "4.4.4.4")).status).not.toBe(429);
    fx.clock.now += 3_600_000;
    expect((await redeem("S".repeat(56), "3.3.3.3")).status).not.toBe(429);
  });
  async function newCodeAt(auth: Record<string, string>, offsetS: number): Promise<string> {
    const stationId = (await verifyStationFrom(auth)).stationId;
    const exp = Math.floor(fx.clock.now / 1000) + offsetS;
    await fx.deps.repo.insertCode("staleNonc0", stationId, exp * 1000);
    return issuePairingCode({ stationId, nonce: "staleNonc0", exp }, KEY);
  }
  async function verifyStationFrom(auth: Record<string, string>): Promise<{ stationId: string }> {
    const part = (auth.authorization ?? "").split(".");
    return { stationId: part[2] ?? "" };
  }
});
async function pairOne(): Promise<{ id: string; gid: string; guardianKey: string; header: Record<string, string> }> {
  const { id, auth } = await station();
  const body = PairResponseSchema.parse(await (await redeem(await newCode(auth))).json());
  return { id, gid: body.gid, guardianKey: body.guardianKey, header: { authorization: `Bearer ${body.guardianKey}` } };
}
describe("GET /api/guardian/live (R5.3)", () => {
  it("answers live: false when the station has no session", async () => {
    const g = await pairOne();
    const res = await call(fx.app, "GET", "/api/guardian/live", g.header);
    expect(GuardianLiveResponseSchema.parse(await res.json())).toEqual({ ok: true, live: false });
  });
  it("answers the session and a guardian token bound to this room, role and gid when a call is live", async () => {
    const g = await pairOne();
    const expiresAt = fx.clock.now + 3_600_000;
    await fx.rooms.init(liveRoom(g.id), {
      meta: { sessionId: "sess-aaaaaaaaaaa", stationId: g.id, nickname: "Amma", mode: "live", lang: "en", origin: "https://keen.example", createdAt: fx.clock.now, expiresAt },
      guardians: [{ gid: g.gid, kind: "seance", chatId: null, lang: "ta" }],
    });
    const body = GuardianLiveResponseSchema.parse(await (await call(fx.app, "GET", "/api/guardian/live", g.header)).json());
    expect(body).toMatchObject({ ok: true, live: true, sessionId: "sess-aaaaaaaaaaa", expiresAt });
    const claims = await verifyToken((body as { guardianToken: string }).guardianToken, KEY, Math.floor(fx.clock.now / 1000));
    expect(claims).toEqual({ sessionId: "sess-aaaaaaaaaaa", stationId: g.id, role: "guardian", gid: g.gid, exp: Math.floor(expiresAt / 1000) });
  });
  it("answers 401 for a missing, tampered, deleted or other-kind key, and for an unpaired guardian", async () => {
    const g = await pairOne();
    expect((await call(fx.app, "GET", "/api/guardian/live")).status).toBe(401);
    expect((await call(fx.app, "GET", "/api/guardian/live", { authorization: `${g.header.authorization}x` })).status).toBe(401);
    const ghost = await signGuardianKey(g.id, "ghostghost12", KEY);
    expect((await call(fx.app, "GET", "/api/guardian/live", { authorization: `Bearer ${ghost}` })).status).toBe(401);
    await fx.deps.repo.deleteGuardian(g.id, g.gid);
    expect((await call(fx.app, "GET", "/api/guardian/live", g.header)).status).toBe(401);
  });
});
describe("DELETE /api/guardian/me (R6.1)", () => {
  it("deletes the row, drops the guardian from a live room and answers ok; the key stops working", async () => {
    const g = await pairOne();
    expect((await call(fx.app, "DELETE", "/api/guardian/me", g.header)).status).toBe(200);
    expect(await fx.deps.repo.findGuardian(g.gid)).toBeNull();
    expect(fx.rooms.calls).toContain(`remove:${liveRoom(g.id)}:${g.gid}`);
    expect((await call(fx.app, "DELETE", "/api/guardian/me", g.header)).status).toBe(401);
    expect((await call(fx.app, "GET", "/api/guardian/live", g.header)).status).toBe(401);
  });
  it("answers 401 without a valid key", async () => {
    expect((await call(fx.app, "DELETE", "/api/guardian/me")).status).toBe(401);
  });
});
