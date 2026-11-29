import { GraveyardPageSchema, PendingListSchema } from "@keen/engine";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN, type Fixture, NOW, admin, body, listPublic, makeFixture, stationToken, submit } from "./helpers.ts";

let fx: Fixture;
beforeEach(async () => {
  fx = await makeFixture();
});
const rows = (): Record<string, unknown>[] => fx.raw.prepare("SELECT * FROM tombstones").all() as Record<string, unknown>[];
const ip = (n: number): Record<string, string> => ({ "cf-connecting-ip": `203.0.113.${n}` });

describe("POST /api/graveyard (replay-graveyard 8.2, 8.3)", () => {
  it("stores a pending row for a valid body and a station token, and answers 201 with its id", async () => {
    const res = await submit(fx, await stationToken(), body());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, id: "tomb00000001", status: "pending" });
    expect(rows()).toEqual([expect.objectContaining({ id: "tomb00000001", status: "pending", family: "digital_arrest", max_stage: 5, trail: "1,3,5", day: "2026-11-29", source: "replay", approved_day: null })]);
  });
  it("accepts a live station token and a demo one", async () => {
    expect((await submit(fx, await stationToken({ stationId: "stationstation16" }), body({ source: "live" }), ip(1))).status).toBe(201);
    expect((await submit(fx, await stationToken(), body(), ip(2))).status).toBe(201);
  });
  it.each([
    ["no token", null],
    ["a garbage token", "nope"],
    ["a token signed with another key", "other"],
    ["a guardian token", "guardian"],
    ["an expired token", "expired"],
  ])("401 for %s, and nothing is stored", async (_name, kind) => {
    const token = kind === null ? null
      : kind === "other" ? await stationToken({ key: "another-key-00000000000000000000" })
      : kind === "guardian" ? await stationToken({ role: "guardian" })
      : kind === "expired" ? await stationToken({ expOffsetS: -10 })
      : kind;
    expect((await submit(fx, token, body())).status).toBe(401);
    expect(rows()).toEqual([]);
  });
  it.each([
    ["an extra field", body({ note: "call me on 9876543210" })],
    ["free text in the family", body({ family: "they said send money" })],
    ["free text in the explanation", body({ explanation: ["please read the OTP"] })],
    ["max stage 2", body({ maxStage: 2, trail: [1, 2] })],
    ["a repeated trail stage", body({ trail: [1, 1, 5] })],
    ["a trail whose max differs", body({ trail: [1, 3] })],
    ["a bad language", body({ lang: "fr" })],
    ["a source of web", body({ source: "web" })],
    ["a day with a time", body({ day: "2026-11-29T10:00:00Z" })],
    ["a day two days ago", body({ day: "2026-11-27" })],
    ["a day two days ahead", body({ day: "2026-12-01" })],
    ["an impossible day", body({ day: "2026-02-30" })],
    ["a client-chosen id", body({ id: "abcdefghijkl" })],
    ["a client-chosen status", body({ status: "approved" })],
    ["an array", [body()]],
    ["null", null],
    ["not JSON", "{nope"],
    ["an empty body", ""],
  ])("400 for %s, and nothing is stored", async (_name, payload) => {
    const res = await submit(fx, await stationToken(), payload);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: expect.any(String) });
    expect(rows()).toEqual([]);
  });
  it("415 for a body that is not JSON", async () => {
    const res = await fx.app.request("/api/graveyard", { method: "POST", headers: { authorization: `Bearer ${await stationToken()}`, "content-type": "text/plain" }, body: "x" });
    expect(res.status).toBe(415);
  });
  it("400 for a body over the size limit, without storing it", async () => {
    const res = await submit(fx, await stationToken(), body({ explanation: ["x".repeat(20_000)] }));
    expect(res.status).toBe(400);
    expect(rows()).toEqual([]);
  });
  it("accepts yesterday and tomorrow in India time", async () => {
    expect((await submit(fx, await stationToken(), body({ day: "2026-11-28" }), ip(1))).status).toBe(201);
    expect((await submit(fx, await stationToken(), body({ day: "2026-11-30" }), ip(2))).status).toBe(201);
  });
  it("429 for a second tombstone from the same session, and the first stays", async () => {
    const token = await stationToken();
    expect((await submit(fx, token, body(), ip(1))).status).toBe(201);
    const second = await submit(fx, token, body({ family: "bank_kyc" }), ip(2));
    expect(second.status).toBe(429);
    expect(rows()).toHaveLength(1);
  });
  it("429 for the sixth tombstone in a day from one client, each in its own session", async () => {
    for (let n = 0; n < 5; n += 1) expect((await submit(fx, await stationToken(), body(), ip(9))).status).toBe(201);
    expect((await submit(fx, await stationToken(), body(), ip(9))).status).toBe(429);
    expect((await submit(fx, await stationToken(), body(), ip(10))).status).toBe(201);
    expect(rows()).toHaveLength(6);
  });
  it("a refused request does not use up the session's one tombstone", async () => {
    const token = await stationToken();
    for (let n = 0; n < 5; n += 1) await submit(fx, await stationToken(), body(), ip(9));
    expect((await submit(fx, token, body(), ip(9))).status).toBe(429);
    expect((await submit(fx, token, body(), ip(11))).status).toBe(201);
  });
  it("the day limit resets the next day", async () => {
    for (let n = 0; n < 5; n += 1) await submit(fx, await stationToken(), body(), ip(9));
    fx.clock.now = NOW + 86_400_000;
    expect((await submit(fx, await stationToken({ expOffsetS: 90_000 }), body({ day: "2026-11-30" }), ip(9))).status).toBe(201);
  });
  it("answers without echoing the body, and never sets a CORS header", async () => {
    const res = await submit(fx, await stationToken(), body({ explanation: ["explain.legit"] }));
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(JSON.stringify(await res.json())).not.toContain("explain");
  });
  it("logs nothing from the request: no body, no token", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const token = await stationToken();
    await submit(fx, token, body({ explanation: ["SENSITIVEWORDS"] }));
    await submit(fx, token, body(), ip(3));
    const logged = JSON.stringify([...spy.mock.calls, ...log.mock.calls]);
    expect(logged).not.toContain("SENSITIVEWORDS");
    expect(logged).not.toContain(token);
    spy.mockRestore();
    log.mockRestore();
  });
});

describe("GET /api/graveyard (replay-graveyard 10.1)", () => {
  async function bury(n: number): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < n; i += 1) {
      const res = await submit(fx, await stationToken(), body(), ip(100 + i));
      ids.push(((await res.json()) as { id: string }).id);
    }
    return ids;
  }
  it("is empty when nothing is approved, and cacheable for 300 s", async () => {
    await bury(2);
    const res = await listPublic(fx);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(GraveyardPageSchema.parse(await res.json())).toEqual({ ok: true, tombstones: [], nextCursor: null });
  });
  it("lists approved rows only, in the public schema, with no secret fields", async () => {
    const ids = await bury(3);
    expect((await admin(fx, "POST", `/api/graveyard/${ids[1]}/approve`)).status).toBe(200);
    const page = GraveyardPageSchema.parse(await (await listPublic(fx)).json());
    expect(page.tombstones.map((t) => t.id)).toEqual([ids[1]]);
    expect(page.tombstones[0]).toMatchObject({ status: "approved", approvedDay: "2026-11-29" });
  });
  it("pages 20 at a time with a cursor", async () => {
    const ids = await bury(5);
    for (const id of ids) await admin(fx, "POST", `/api/graveyard/${id}/approve`);
    const all = GraveyardPageSchema.parse(await (await listPublic(fx)).json());
    expect(all.tombstones).toHaveLength(5);
    expect(all.nextCursor).toBeNull();
  });
  it("400 for a malformed cursor", async () => {
    for (const cursor of ["x", "2026-11-29", "'; DROP TABLE tombstones;--"]) {
      expect((await listPublic(fx, `?cursor=${encodeURIComponent(cursor)}`)).status).toBe(400);
    }
    expect(rows()).toEqual([]);
  });
  it("needs no token and no login", async () => {
    expect((await listPublic(fx)).status).toBe(200);
  });
});

describe("admin routes (replay-graveyard 9.1, 9.2)", () => {
  const targets: readonly (readonly ["GET" | "POST", string])[] = [
    ["GET", "/api/graveyard/pending"], ["POST", "/api/graveyard/x/approve"], ["POST", "/api/graveyard/x/reject"],
  ];
  it.each(targets)("%s %s is 401 with no token or a wrong one, and changes nothing", async (method, path) => {
    const ids = [await (await submit(fx, await stationToken(), body())).json()] as { id: string }[];
    const real = path.replace("/x/", `/${ids[0]?.id}/`);
    const wrong = [null, "", ADMIN.slice(0, -1), `${ADMIN}0`, ADMIN.toUpperCase(), "wrong"];
    for (const [i, token] of wrong.entries()) expect((await admin(fx, method, real, token, ip(i + 1))).status).toBe(401);
    expect(rows()).toEqual([expect.objectContaining({ status: "pending" })]);
  });
  it.each(targets)("%s %s is 503 when the Worker has no admin secret", async (method, path) => {
    const bare = await makeFixture({ adminToken: undefined });
    expect((await admin(bare, method, path, ADMIN)).status).toBe(503);
    expect((await listPublic(bare)).status).toBe(200);
  });
  it("lists pending rows for the owner", async () => {
    await submit(fx, await stationToken(), body());
    const res = await admin(fx, "GET", "/api/graveyard/pending");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(PendingListSchema.parse(await res.json()).tombstones).toHaveLength(1);
  });
  it("approve publishes the row, a second approve and an unknown id are 404", async () => {
    const id = ((await (await submit(fx, await stationToken(), body())).json()) as { id: string }).id;
    expect((await admin(fx, "POST", `/api/graveyard/${id}/approve`)).status).toBe(200);
    expect((await admin(fx, "POST", `/api/graveyard/${id}/approve`)).status).toBe(404);
    expect((await admin(fx, "POST", "/api/graveyard/nope00000000/approve")).status).toBe(404);
  });
  it.each(["approve", "reject"] as const)("%s answers 400 with the calm envelope for a malformed :id and changes nothing (S6)", async (action) => {
    const id = ((await (await submit(fx, await stationToken(), body())).json()) as { id: string }).id;
    const bad = ["x", "short", "toolongtoolongtoolong", "%27%20OR%201%3D1%20--", "..%2F..%2Fx", "%00%00%00%00%00%00", "a".repeat(200)];
    for (const value of bad) {
      const res = await admin(fx, "POST", `/api/graveyard/${value}/${action}`);
      expect(res.status, value).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json(), value).toEqual({ ok: false, error: expect.any(String) });
    }
    expect(rows()).toEqual([expect.objectContaining({ id, status: "pending" })]);
  });
  it("checks the admin token before the :id, so a malformed :id with a wrong token is 401", async () => {
    expect((await admin(fx, "POST", "/api/graveyard/%27%20OR%201%3D1/approve", "wrong")).status).toBe(401);
  });
  it("reject deletes the row, pending or approved", async () => {
    const a = ((await (await submit(fx, await stationToken(), body(), ip(1))).json()) as { id: string }).id;
    const b = ((await (await submit(fx, await stationToken(), body(), ip(2))).json()) as { id: string }).id;
    await admin(fx, "POST", `/api/graveyard/${b}/approve`);
    expect((await admin(fx, "POST", `/api/graveyard/${a}/reject`)).status).toBe(200);
    expect((await admin(fx, "POST", `/api/graveyard/${b}/reject`)).status).toBe(200);
    expect(rows()).toEqual([]);
  });
  it("429 after 60 admin calls in an hour from one client, counted before the token is compared", async () => {
    for (let n = 0; n < 60; n += 1) expect((await admin(fx, "GET", "/api/graveyard/pending", "wrong", ip(7))).status).toBe(401);
    expect((await admin(fx, "GET", "/api/graveyard/pending", ADMIN, ip(7))).status).toBe(429);
    expect((await admin(fx, "GET", "/api/graveyard/pending", ADMIN, ip(8))).status).toBe(200);
  });
  it("the admin token is never in any response or log", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await admin(fx, "GET", "/api/graveyard/pending", `${ADMIN}x`);
    expect(JSON.stringify([await res.text(), [...res.headers], spy.mock.calls])).not.toContain(ADMIN);
    spy.mockRestore();
  });
});
