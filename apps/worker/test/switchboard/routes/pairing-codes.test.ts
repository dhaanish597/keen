import { beforeEach, describe, expect, it } from "vitest";
import { PairingCodeResponseSchema, StationCreateResponseSchema } from "@keen/engine/switchboard";
import { stationRoutes } from "../../../src/routes/stations.ts";
import { PAIRING_TTL_S, readPairingCode } from "../../../src/signing/pairing-code.ts";
import { SWITCHBOARD_LIMITS } from "../../../src/stations/limits.ts";
import { KEY, type Fixture, call, makeFixture, post } from "../helpers/fake-deps.ts";
let fx: Fixture;
beforeEach(async () => { fx = await makeFixture((app, deps) => app.route("/", stationRoutes(deps))); });
async function station(ip = "1.1.1.1") {
  const body = StationCreateResponseSchema.parse(await (await post(fx.app, "/api/stations", { nickname: "Amma", lang: "en" }, { "cf-connecting-ip": ip })).json());
  return { id: body.stationId, auth: { authorization: `Bearer ${body.stationCredential}` } };
}
const issue = (auth: Record<string, string>) => fx.app.request("https://keen.example/api/stations/me/pairing-codes", { method: "POST", headers: auth });
describe("POST /api/stations/me/pairing-codes (R3.1 to R3.3)", () => {
  it("answers the code, a fragment pairUrl, the Telegram deep link and a 30-minute expiry", async () => {
    const { id, auth } = await station();
    const res = await issue(auth);
    expect(res.status).toBe(200);
    const body = PairingCodeResponseSchema.parse(await res.json());
    expect(body.code).toHaveLength(56);
    expect(body.pairUrl).toBe(`https://keen.example/pair#c=${body.code}`);
    expect(new URL(body.pairUrl).search).toBe("");
    expect(body.telegramUrl).toBe(`https://t.me/KeenOperatorBot?start=${body.code}`);
    expect(body.expiresAt).toBe(Math.floor(fx.clock.now / 1000) * 1000 + PAIRING_TTL_S * 1000);
    const claims = await readPairingCode(body.code, KEY, Math.floor(fx.clock.now / 1000));
    expect(claims?.stationId).toBe(id);
    expect(fx.raw.prepare("SELECT station_id, expires_at, used_at FROM pairing_codes").all()).toEqual([
      { station_id: id, expires_at: body.expiresAt, used_at: null },
    ]);
  });
  it("answers 401 without a valid station credential and stores nothing", async () => {
    expect((await issue({})).status).toBe(401);
    expect((await issue({ authorization: "Bearer v1.sk.nope" })).status).toBe(401);
    expect(fx.raw.prepare("SELECT COUNT(*) AS n FROM pairing_codes").get()).toEqual({ n: 0 });
  });
  it("allows 10 codes per station per UTC day, then 429; another station and the next day are unaffected", async () => {
    const a = await station("1.1.1.1");
    const b = await station("2.2.2.2");
    for (let i = 0; i < SWITCHBOARD_LIMITS.codesPerStationDay.limit; i += 1) expect((await issue(a.auth)).status).toBe(200);
    const blocked = await issue(a.auth);
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ ok: false, error: expect.any(String) });
    expect((await issue(b.auth)).status).toBe(200);
    fx.clock.now += 86_400_000;
    expect((await issue(a.auth)).status).toBe(200);
  });
  it("issues distinct codes", async () => {
    const { auth } = await station();
    const codes = new Set<string>();
    for (let i = 0; i < 5; i += 1) codes.add(PairingCodeResponseSchema.parse(await (await issue(auth)).json()).code);
    expect(codes.size).toBe(5);
    void call;
  });
});
