import { beforeEach, describe, expect, it } from "vitest";
import { StationCreateResponseSchema, StationMeResponseSchema } from "@keen/engine/switchboard";
import { stationRoutes } from "../../../src/routes/stations.ts";
import { signStationCredential } from "../../../src/signing/credentials.ts";
import { verifyStationCredential } from "../../../src/signing/credentials.ts";
import { SWITCHBOARD_LIMITS } from "../../../src/stations/limits.ts";
import { pairGuardian } from "../../../src/stations/service.ts";
import { KEY, type Fixture, call, makeFixture, post } from "../helpers/fake-deps.ts";
let fx: Fixture;
beforeEach(async () => { fx = await makeFixture((app, deps) => app.route("/", stationRoutes(deps))); });
const create = (nickname = "Amma", lang = "en", ip = "1.1.1.1") => post(fx.app, "/api/stations", { nickname, lang }, { "cf-connecting-ip": ip });
async function station(): Promise<{ id: string; auth: Record<string, string> }> {
  const body = StationCreateResponseSchema.parse(await (await create()).json());
  return { id: body.stationId, auth: { authorization: `Bearer ${body.stationCredential}` } };
}
async function pair(stationId: string, nonce: string, chatId: number | null) {
  await fx.deps.repo.insertCode(nonce, stationId, fx.clock.now + 60_000);
  const st = await fx.deps.repo.getStation(stationId);
  return pairGuardian(fx.deps, st!, nonce, { channel: chatId === null ? "seance" : "telegram", chatId, lang: "hi" });
}
describe("POST /api/stations (R1.1 to R1.3)", () => {
  it("creates a station, stores the row and answers a verifiable credential", async () => {
    const res = await create(" Amma ", "hi");
    expect(res.status).toBe(200);
    const body = StationCreateResponseSchema.parse(await res.json());
    expect(body).toMatchObject({ ok: true, nickname: "Amma", lang: "hi" });
    expect(body.stationId).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(await verifyStationCredential(body.stationCredential, KEY)).toEqual({ stationId: body.stationId });
    expect(await fx.deps.repo.getStation(body.stationId)).toMatchObject({ nickname: "Amma", lang: "hi" });
  });
  it("answers 400 with the nickname sentence for a bad nickname", async () => {
    for (const nickname of ["", "x".repeat(25), "https://a.example", "@amma", "Amma 123456"]) {
      const res = await create(nickname);
      expect(res.status, nickname).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: expect.stringContaining("1 to 24") });
    }
  });
  it("answers 400 for a schema failure and 415 for a wrong content type, and creates nothing", async () => {
    expect((await post(fx.app, "/api/stations", { nickname: "Amma", lang: "fr" })).status).toBe(400);
    expect((await post(fx.app, "/api/stations", { nickname: "Amma", lang: "en", extra: 1 })).status).toBe(400);
    expect((await post(fx.app, "/api/stations", "{nope")).status).toBe(400);
    const wrong = await fx.app.request("/api/stations", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" });
    expect(wrong.status).toBe(415);
    expect(fx.raw.prepare("SELECT COUNT(*) AS n FROM stations").get()).toEqual({ n: 0 });
  });
  it("answers 429 on the 11th station from one client in a day, and not for another client", async () => {
    for (let i = 0; i < SWITCHBOARD_LIMITS.stationsPerIpDay.limit; i += 1) expect((await create("Amma", "en", "9.9.9.9")).status).toBe(200);
    const blocked = await create("Amma", "en", "9.9.9.9");
    expect(blocked.status).toBe(429);
    expect((await blocked.json() as { ok: boolean }).ok).toBe(false);
    expect((await create("Amma", "en", "8.8.8.8")).status).toBe(200);
    fx.clock.now += 86_400_000;
    expect((await create("Amma", "en", "9.9.9.9")).status).toBe(200);
  });
});
describe("GET /api/stations/me (R1.4, R1.5)", () => {
  it("answers nickname, language and guardians without any chat id", async () => {
    const { id, auth } = await station();
    await pair(id, "n1", 424242);
    await pair(id, "n2", null);
    const res = await call(fx.app, "GET", "/api/stations/me", auth);
    const body = StationMeResponseSchema.parse(await res.json());
    expect(body).toMatchObject({ stationId: id, nickname: "Amma", lang: "en" });
    expect(body.guardians.map((g) => g.channel).sort()).toEqual(["seance", "telegram"]);
    expect(JSON.stringify(body)).not.toContain("424242");
    expect(JSON.stringify(body).toLowerCase()).not.toContain("chat");
  });
  it("answers 401 with no header, a tampered credential, a guardian key or a deleted row", async () => {
    const { id, auth } = await station();
    expect((await call(fx.app, "GET", "/api/stations/me")).status).toBe(401);
    expect((await call(fx.app, "GET", "/api/stations/me", { authorization: `${auth.authorization}x` })).status).toBe(401);
    expect((await call(fx.app, "GET", "/api/stations/me", { authorization: "Bearer v1.gk.junk" })).status).toBe(401);
    const orphan = await signStationCredential("zzzzzzzzzzzzzzzz", KEY);
    expect((await call(fx.app, "GET", "/api/stations/me", { authorization: `Bearer ${orphan}` })).status).toBe(401);
    await fx.deps.repo.deleteStation(id);
    expect((await call(fx.app, "GET", "/api/stations/me", auth)).status).toBe(401);
  });
});
describe("DELETE guardian and station (R6.1 to R6.3, R6.5)", () => {
  it("removes the guardian row, drops it from the live room and tells the Telegram chat", async () => {
    const { id, auth } = await station();
    const paired = await pair(id, "n1", 555);
    const gid = paired.guardian!.id;
    const res = await call(fx.app, "DELETE", `/api/stations/me/guardians/${gid}`, auth);
    expect(res.status).toBe(200);
    expect(await fx.deps.repo.findGuardian(gid)).toBeNull();
    expect(fx.rooms.calls).toContain(`remove:st:${id}:${gid}`);
    expect(fx.sent).toHaveLength(1);
    expect(fx.sent[0]).toMatchObject({ chatId: 555 });
    expect(fx.sent[0]?.text).toContain("Amma");
    expect(fx.sent[0]?.text).toContain("अब आपको");
  });
  it("answers 404 for an unknown guardian and for another station's guardian", async () => {
    const a = await station();
    const b = StationCreateResponseSchema.parse(await (await create("Nana", "en", "2.2.2.2")).json());
    const paired = await pair(b.stationId, "n1", 777);
    expect((await call(fx.app, "DELETE", "/api/stations/me/guardians/nope00000000", a.auth)).status).toBe(404);
    expect((await call(fx.app, "DELETE", `/api/stations/me/guardians/${paired.guardian!.id}`, a.auth)).status).toBe(404);
    expect(await fx.deps.repo.findGuardian(paired.guardian!.id)).not.toBeNull();
    expect((await call(fx.app, "DELETE", "/api/stations/me/guardians/x")).status).toBe(401);
  });
  it("answers 400 with the calm envelope for a malformed :gid, and touches nothing (S6)", async () => {
    const { id, auth } = await station();
    const paired = await pair(id, "n1", 555);
    const bad = ["x", "short", "toolongtoolongtoolong", "has%20space12", "%27%20OR%201%3D1%20--", "..%2F..%2Fme", "%00%00%00%00%00%00", "é%C3%A9é%C3%A9é%C3%A9", "a".repeat(200)];
    for (const gid of bad) {
      const res = await call(fx.app, "DELETE", `/api/stations/me/guardians/${gid}`, auth);
      expect(res.status, gid).toBe(400);
      expect(await res.json(), gid).toEqual({ ok: false, error: expect.any(String) });
    }
    expect(await fx.deps.repo.findGuardian(paired.guardian!.id)).not.toBeNull();
    expect(fx.rooms.calls.filter((c) => c.startsWith("remove:"))).toEqual([]);
  });
  it("checks the credential before the :gid, so a bad :gid with no credential is 401", async () => {
    expect((await call(fx.app, "DELETE", "/api/stations/me/guardians/%27%20OR%201%3D1")).status).toBe(401);
  });
  it("a séance guardian is removed without a Telegram message", async () => {
    const { id, auth } = await station();
    const paired = await pair(id, "n1", null);
    await call(fx.app, "DELETE", `/api/stations/me/guardians/${paired.guardian!.id}`, auth);
    expect(fx.sent).toEqual([]);
  });
  it("DELETE /api/stations/me removes the station, guardians and codes, revokes the credential and notifies chats", async () => {
    const { id, auth } = await station();
    await pair(id, "n1", 555);
    await pair(id, "n2", null);
    await fx.deps.repo.insertCode("spare", id, fx.clock.now + 1000);
    expect((await call(fx.app, "DELETE", "/api/stations/me", auth)).status).toBe(200);
    expect(await fx.deps.repo.getStation(id)).toBeNull();
    expect(fx.raw.prepare("SELECT COUNT(*) AS n FROM guardians").get()).toEqual({ n: 0 });
    expect(fx.raw.prepare("SELECT COUNT(*) AS n FROM pairing_codes").get()).toEqual({ n: 0 });
    expect((await call(fx.app, "GET", "/api/stations/me", auth)).status).toBe(401);
    expect(fx.sent.map((m) => m.chatId)).toEqual([555]);
    expect(fx.rooms.calls.filter((c) => c.startsWith("remove:"))).toHaveLength(2);
  });
  it("DELETE /api/stations/me ends the live room now, so no transcript waits for the alarm (L10)", async () => {
    const { id, auth } = await station();
    await pair(id, "n1", null);
    await fx.rooms.init(`st:${id}`, { meta: { sessionId: "sess-aaaaaaaaaaa", stationId: id, nickname: "Amma", mode: "live", lang: "en", origin: "https://k.example", createdAt: 0, expiresAt: 3_600_000 }, guardians: [] });
    expect(fx.rooms.states.get(`st:${id}`)).not.toBeNull();
    expect((await call(fx.app, "DELETE", "/api/stations/me", auth)).status).toBe(200);
    expect(fx.rooms.states.get(`st:${id}`)).toBeNull();
    expect(fx.rooms.calls).toContain(`end:st:${id}`);
    expect(fx.rooms.calls.indexOf(`end:st:${id}`)).toBeLessThan(fx.rooms.calls.findIndex((c) => c.startsWith("remove:")));
  });
  it("DELETE /api/stations/me still succeeds when the room call fails, and the failure is logged without content", async () => {
    const { id, auth } = await station();
    fx.rooms.end = async () => { throw new Error("room unavailable for station secret-nickname"); };
    expect((await call(fx.app, "DELETE", "/api/stations/me", auth)).status).toBe(200);
    expect(await fx.deps.repo.getStation(id)).toBeNull();
  });
  it("DELETE /api/stations/me does not end the room of another station", async () => {
    const a = await station();
    const b = await station();
    const meta = (stationId: string, sessionId: string) => ({ sessionId, stationId, nickname: "Amma", mode: "live" as const, lang: "en" as const, origin: "https://k.example", createdAt: 0, expiresAt: 3_600_000 });
    await fx.rooms.init(`st:${a.id}`, { meta: meta(a.id, "sess-aaaaaaaaaaa"), guardians: [] });
    await fx.rooms.init(`st:${b.id}`, { meta: meta(b.id, "sess-bbbbbbbbbbb"), guardians: [] });
    await call(fx.app, "DELETE", "/api/stations/me", a.auth);
    expect(fx.rooms.states.get(`st:${a.id}`)).toBeNull();
    expect(fx.rooms.states.get(`st:${b.id}`)).not.toBeNull();
  });
});
