import { beforeEach, describe, expect, it } from "vitest";
import { SessionCreateResponseSchema, StationCreateResponseSchema } from "@keen/engine/switchboard";
import { sessionRoutes } from "../../../src/routes/sessions.ts";
import { stationRoutes } from "../../../src/routes/stations.ts";
import { verifyToken } from "../../../src/signing/tokens.ts";
import { pairGuardian } from "../../../src/stations/service.ts";
import { SWITCHBOARD_LIMITS } from "../../../src/stations/limits.ts";
import { KEY, type Fixture, makeFixture, post } from "../helpers/fake-deps.ts";
let fx: Fixture;
beforeEach(async () => {
  fx = await makeFixture((app, deps) => { app.route("/", stationRoutes(deps)); app.route("/", sessionRoutes(deps)); });
});
async function station() {
  const body = StationCreateResponseSchema.parse(await (await post(fx.app, "/api/stations", { nickname: "Amma", lang: "en" }, { "cf-connecting-ip": "5.5.5.5" })).json());
  return { id: body.stationId, auth: { authorization: `Bearer ${body.stationCredential}` } };
}
const create = (body: unknown, headers: Record<string, string> = {}) =>
  fx.app.request("https://keen.example/api/sessions", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
describe("POST /api/sessions, live (R7.1, R7.2, R7.4)", () => {
  it("loads the station's guardians into its room and answers a station token that expires with the session", async () => {
    const { id, auth } = await station();
    for (const [nonce, chat] of [["n1", 11], ["n2", null]] as const) {
      await fx.deps.repo.insertCode(nonce, id, fx.clock.now + 60_000);
      await pairGuardian(fx.deps, (await fx.deps.repo.getStation(id))!, nonce, { channel: chat === null ? "seance" : "telegram", chatId: chat, lang: "hi" });
    }
    const res = await create({ mode: "live", lang: "en" }, auth);
    expect(res.status).toBe(200);
    const body = SessionCreateResponseSchema.parse(await res.json());
    if (body.mode !== "live") throw new Error("expected live");
    expect(body.expiresAt).toBe(fx.clock.now + 60 * 60_000);
    expect(body.guardians.map((g) => g.channel).sort()).toEqual(["seance", "telegram"]);
    expect(JSON.stringify(body)).not.toContain('"chat');
    const claims = await verifyToken(body.stationToken, KEY, Math.floor(fx.clock.now / 1000));
    expect(claims).toEqual({ sessionId: body.sessionId, stationId: id, role: "station", gid: null, exp: Math.floor(body.expiresAt / 1000) });
    const room = fx.rooms.states.get(`st:${id}`);
    expect(room?.meta).toMatchObject({ sessionId: body.sessionId, stationId: id, nickname: "Amma", mode: "live", origin: "https://keen.example", expiresAt: body.expiresAt });
    expect(room?.guardians.map((g) => g.kind).sort()).toEqual(["seance", "telegram"]);
  });
  it("a second session for the same station goes to the same room and replaces the first", async () => {
    const { id, auth } = await station();
    const first = SessionCreateResponseSchema.parse(await (await create({ mode: "live", lang: "en" }, auth)).json());
    const second = SessionCreateResponseSchema.parse(await (await create({ mode: "live", lang: "en" }, auth)).json());
    expect(second.sessionId).not.toBe(first.sessionId);
    expect(fx.rooms.calls.filter((c) => c === `init:st:${id}`)).toHaveLength(2);
    expect(fx.rooms.states.get(`st:${id}`)?.meta.sessionId).toBe(second.sessionId);
  });
  it("answers 401 for live with no credential, a tampered one or a deleted station, and creates no room", async () => {
    const { id, auth } = await station();
    expect((await create({ mode: "live", lang: "en" })).status).toBe(401);
    expect((await create({ mode: "live", lang: "en" }, { authorization: `${auth.authorization}x` })).status).toBe(401);
    await fx.deps.repo.deleteStation(id);
    expect((await create({ mode: "live", lang: "en" }, auth)).status).toBe(401);
    expect(fx.rooms.calls).toEqual([]);
  });
  it("still starts with no guardians when the guardian lookup fails (D1 down)", async () => {
    const down = await makeFixture((app, deps) => { app.route("/", stationRoutes(deps)); app.route("/", sessionRoutes(deps)); }, true,
      (deps) => ({ ...deps, repo: { ...deps.repo, listGuardians: async () => { throw new Error("d1 down"); } } }));
    const made = StationCreateResponseSchema.parse(await (await post(down.app, "/api/stations", { nickname: "Amma", lang: "en" })).json());
    const res = await down.app.request("https://keen.example/api/sessions", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${made.stationCredential}` },
      body: JSON.stringify({ mode: "live", lang: "en" }),
    });
    expect(res.status).toBe(200);
    const body = SessionCreateResponseSchema.parse(await res.json());
    expect(body).toMatchObject({ mode: "live", guardians: [] });
    expect(down.rooms.states.get(`st:${made.stationId}`)?.guardians).toEqual([]);
  });
});
describe("POST /api/sessions, demo (R7.3, R16.2)", () => {
  it("needs no credential, makes a separate demo room and a fragment-only demo guardian link", async () => {
    const res = await create({ mode: "demo", lang: "en" });
    expect(res.status).toBe(200);
    const body = SessionCreateResponseSchema.parse(await res.json());
    if (body.mode !== "demo") throw new Error("expected demo");
    const url = new URL(body.demoGuardianUrl);
    expect(url.origin + url.pathname).toBe(`https://keen.example/seance/${body.sessionId}`);
    expect(url.search).toBe("");
    const token = url.hash.replace(/^#t=/, "");
    const claims = await verifyToken(token, KEY, Math.floor(fx.clock.now / 1000));
    expect(claims).toMatchObject({ sessionId: body.sessionId, stationId: null, role: "guardian", exp: Math.floor(body.expiresAt / 1000) });
    const stationClaims = await verifyToken(body.stationToken, KEY, Math.floor(fx.clock.now / 1000));
    expect(stationClaims).toMatchObject({ sessionId: body.sessionId, stationId: null, role: "station", gid: null });
    const room = fx.rooms.states.get(`demo:${body.sessionId}`);
    expect(room?.meta.mode).toBe("demo");
    expect(room?.guardians).toHaveLength(1);
    expect(room?.guardians[0]).toMatchObject({ kind: "demo", chatId: null, gid: claims?.gid });
  });
  it("never issues a demo link for a live session", async () => {
    const { auth } = await station();
    const body = await (await create({ mode: "live", lang: "en" }, auth)).json();
    expect(JSON.stringify(body)).not.toContain("demoGuardianUrl");
    expect(JSON.stringify(body)).not.toContain("/seance/");
  });
});
describe("POST /api/sessions, errors and limits (R7.5, R7.6)", () => {
  it("answers 415 and 400", async () => {
    expect((await fx.app.request("/api/sessions", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" })).status).toBe(415);
    expect((await create("not json")).status).toBe(400);
    expect((await create({ mode: "other", lang: "en" })).status).toBe(400);
    expect((await create({ mode: "demo" })).status).toBe(400);
    expect((await fx.app.request("/api/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: "{nope" })).status).toBe(400);
  });
  it("answers 429 after 20 sessions from one client in a day, demo and live together", async () => {
    const { auth } = await station();
    const ip = { "cf-connecting-ip": "6.6.6.6" };
    for (let i = 0; i < SWITCHBOARD_LIMITS.sessionsPerIpDay.limit; i += 1) {
      expect((await create(i % 2 ? { mode: "demo", lang: "en" } : { mode: "live", lang: "en" }, { ...ip, ...auth })).status).toBe(200);
    }
    const blocked = await create({ mode: "demo", lang: "en" }, ip);
    expect(blocked.status).toBe(429);
    expect((await create({ mode: "demo", lang: "en" }, { "cf-connecting-ip": "7.7.7.7" })).status).toBe(200);
    fx.clock.now += 86_400_000;
    expect((await create({ mode: "demo", lang: "en" }, ip)).status).toBe(200);
  });
});
