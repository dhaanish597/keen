import { beforeEach, describe, expect, it, vi } from "vitest";
import { telegramRoutes } from "../../../src/routes/telegram.ts";
import { issuePairingCode } from "../../../src/signing/pairing-code.ts";
import { callbackDataFor } from "../../../src/telegram/taar.ts";
import { liveRoom } from "../../../src/stations/service.ts";
import type { Deps } from "../../../src/stations/deps.ts";
import { KEY, SECRET, type Fixture, ENV, makeFixture } from "../helpers/fake-deps.ts";
import { forAll } from "../helpers/prop.ts";
const STATION = "station-aaaaaaaa";
const SESSION = "sess-aaaaaaaaaaa";
let fx: Fixture;
beforeEach(async () => {
  fx = await makeFixture((app, deps) => app.route("/", telegramRoutes(deps)));
  await fx.deps.repo.createStation({ id: STATION, nickname: "Amma", lang: "en", createdAt: 1 });
});
const hook = (body: unknown, secret: string | null = SECRET) =>
  fx.app.request("/api/telegram/webhook", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "content-type": "application/json", ...(secret === null ? {} : { "x-telegram-bot-api-secret-token": secret }) },
  }, ENV);
const msg = (text: string, chat = 5001, lang?: string) => ({
  update_id: 1, message: { message_id: 1, from: { id: chat, is_bot: false, ...(lang ? { language_code: lang } : {}) }, chat: { id: chat, type: "private" }, text },
});
let nonceCounter = 0;
async function code(ttlS = 1800, nonce = `n${String(nonceCounter++).padStart(9, "0")}`): Promise<string> {
  const exp = Math.floor(fx.clock.now / 1000) + ttlS;
  await fx.deps.repo.insertCode(nonce, STATION, exp * 1000);
  return issuePairingCode({ stationId: STATION, nonce, exp }, KEY);
}
const replyOf = async (res: Response) => (await res.json()) as { method?: string; chat_id?: number; text?: string; callback_query_id?: string };
describe("P25 · R12.1 a wrong webhook secret is rejected", () => {
  it("answers 401 and touches neither D1, a room, the counters nor Telegram, for every wrong secret", async () => {
    const touched: string[] = [];
    const spy = (name: string) => new Proxy({}, { get: (_t, prop) => { touched.push(`${name}.${String(prop)}`); throw new Error("touched"); } });
    const guarded: Deps = { repo: spy("repo") as never, counters: spy("counters") as never, telegram: spy("telegram") as never, rooms: spy("rooms") as never, key: KEY, webhookSecret: SECRET, now: () => 0 };
    const app = (await makeFixture((a) => a.route("/", telegramRoutes(() => guarded)))).app;
    const wrong = (rng: { int: (a: number, b: number) => number; pick: <T>(x: readonly T[]) => T }): string | null => {
      const options = [
        () => null, () => "", () => SECRET.slice(0, rng.int(0, SECRET.length - 1)), () => `${SECRET}${rng.pick(["x", "0", "-"])}`,
        () => { const i = rng.int(0, SECRET.length - 1); return `${SECRET.slice(0, i)}${SECRET[i] === "a" ? "b" : "a"}${SECRET.slice(i + 1)}`; },
        () => SECRET.toUpperCase(), () => SECRET.toLowerCase() === SECRET ? SECRET.toUpperCase() : SECRET.toLowerCase(), () => `${SECRET.slice(0, 5)} ${SECRET.slice(5)}`,
        () => "x".repeat(SECRET.length), () => "x".repeat(rng.int(1, 300)),
      ];
      return rng.pick(options)();
    };
    await forAll("P25", (rng) => ({ header: wrong(rng), body: rng.pick([msg("/stop"), "{nope", {}, msg(`/start ${"S".repeat(56)}`)]) }), async ({ header, body }) => {
      if (header === SECRET) return;
      const res = await app.request("/api/telegram/webhook", {
        method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
        headers: { "content-type": "application/json", ...(header === null ? {} : { "x-telegram-bot-api-secret-token": header }) },
      }, ENV);
      expect(res.status, JSON.stringify(header)).toBe(401);
      expect(touched).toEqual([]);
    }, { runs: 300 });
  });
  it("fails closed when the configured secret is empty, even for an empty header", async () => {
    const closed = await makeFixture((a, d) => a.route("/", telegramRoutes(() => ({ ...d(), webhookSecret: "" }))));
    for (const header of [null, ""]) {
      const res = await closed.app.request("/api/telegram/webhook", { method: "POST", body: "{}", headers: header === null ? {} : { "x-telegram-bot-api-secret-token": header } }, ENV);
      expect(res.status).toBe(401);
    }
  });
  it("accepts the exact secret", async () => {
    expect((await hook({ update_id: 1 })).status).toBe(200);
  });
  it("fixed regression (seed 20261135): HTTP strips leading and trailing spaces from a header value, so those are the exact secret", async () => {
    expect((await hook({ update_id: 1 }, `${SECRET} `)).status).toBe(200);
    expect((await hook({ update_id: 1 }, ` ${SECRET}`)).status).toBe(200);
    expect((await hook({ update_id: 1 }, `${SECRET.slice(0, 5)} ${SECRET.slice(5)}`)).status).toBe(401);
  });
});
describe("invalid and unhandled updates (R12.2)", () => {
  it("answers 200 and does nothing for junk bodies and unhandled updates", async () => {
    for (const body of ["{nope", "[]", "5", { update_id: "x" }, { update_id: 1 }, msg("hello"), { update_id: 2, edited_message: { message_id: 1, chat: { id: 1, type: "private" }, text: "/stop" } }]) {
      const res = await hook(body);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    }
    expect(fx.rooms.calls).toEqual([]);
    expect(fx.sent).toEqual([]);
  });
});
describe("pairing through /start (R4.1 to R4.4)", () => {
  it("pairs a Telegram guardian, keeps only the chat id and language, and replies paired with the nickname", async () => {
    const res = await hook(msg(`/start ${await code()}`, 5001, "hi"));
    const reply = await replyOf(res);
    expect(reply).toMatchObject({ method: "sendMessage", chat_id: 5001 });
    expect(reply.text).toContain("Amma");
    expect(reply.text).toContain("तार");
    const [row] = await fx.deps.repo.listGuardians(STATION);
    expect(row).toMatchObject({ channel: "telegram", chatId: 5001, lang: "hi" });
    expect(JSON.stringify(fx.raw.prepare("SELECT * FROM guardians").all())).not.toMatch(/Private|username|first_name/);
  });
  it("tells a live room about a mid-call pairing", async () => {
    await fx.rooms.init(liveRoom(STATION), { meta: { sessionId: SESSION, stationId: STATION, nickname: "Amma", mode: "live", lang: "en", origin: "https://keen.example", createdAt: fx.clock.now, expiresAt: fx.clock.now + 600_000 }, guardians: [] });
    await hook(msg(`/start ${await code()}`));
    expect(fx.rooms.calls.some((c) => c.startsWith(`add:${liveRoom(STATION)}:`))).toBe(true);
  });
  it("a chat that is already paired gets the paired reply and the code stays unused", async () => {
    await hook(msg(`/start ${await code()}`));
    const second = await code();
    const reply = await replyOf(await hook(msg(`/start ${second}`)));
    expect(reply.text).toContain("Amma");
    expect(reply.text).toContain("You are paired");
    expect(await fx.deps.repo.listGuardians(STATION)).toHaveLength(1);
    expect(fx.raw.prepare("SELECT COUNT(*) AS n FROM pairing_codes WHERE used_at IS NULL").get()).toEqual({ n: 1 });
  });
  it("replies used, expired and full for the matching failures", async () => {
    const used = await code();
    await hook(msg(`/start ${used}`, 6001));
    expect((await replyOf(await hook(msg(`/start ${used}`, 6002)))).text).toContain("already used");
    expect((await replyOf(await hook(msg(`/start ${await code(-5)}`, 6003)))).text).toContain("no longer valid");
    expect((await replyOf(await hook(msg(`/start ${"S".repeat(56)}`, 6004)))).text).toContain("no longer valid");
    for (let i = 0; i < 4; i += 1) await hook(msg(`/start ${await code()}`, 7000 + i));
    expect(await fx.deps.repo.listGuardians(STATION)).toHaveLength(5);
    expect((await replyOf(await hook(msg(`/start ${await code()}`, 7100)))).text).toContain("all the family");
  });
  it("a bare /start replies with help and adds nobody", async () => {
    const reply = await replyOf(await hook(msg("/start")));
    expect(reply.text).toContain("To pair");
    expect(await fx.deps.repo.listGuardians(STATION)).toEqual([]);
  });
});
describe("/stop (R6.1)", () => {
  it("deletes every row for the chat, removes it from a live room and replies unpaired", async () => {
    await hook(msg(`/start ${await code()}`, 5001));
    const [row] = await fx.deps.repo.listGuardians(STATION);
    await fx.rooms.init(liveRoom(STATION), { meta: { sessionId: SESSION, stationId: STATION, nickname: "Amma", mode: "live", lang: "en", origin: "https://keen.example", createdAt: fx.clock.now, expiresAt: fx.clock.now + 600_000 }, guardians: [{ gid: row!.id, kind: "telegram", chatId: 5001, lang: "en" }] });
    const reply = await replyOf(await hook(msg("/stop", 5001)));
    expect(reply.text).toBe("You will no longer get taar about Amma.");
    expect(await fx.deps.repo.listGuardians(STATION)).toEqual([]);
    expect(fx.rooms.calls).toContain(`remove:${liveRoom(STATION)}:${row!.id}`);
    expect(fx.rooms.states.get(liveRoom(STATION))?.guardians).toEqual([]);
  });
  it("replies with help when the chat was not paired", async () => {
    expect((await replyOf(await hook(msg("/stop", 9999)))).text).toContain("To pair");
  });
});
describe("Hang up now (R12.3, R12.4)", () => {
  async function live(): Promise<{ gid: string }> {
    await hook(msg(`/start ${await code()}`, 5001));
    const [row] = await fx.deps.repo.listGuardians(STATION);
    await fx.rooms.init(liveRoom(STATION), { meta: { sessionId: SESSION, stationId: STATION, nickname: "Amma", mode: "live", lang: "en", origin: "https://keen.example", createdAt: fx.clock.now, expiresAt: fx.clock.now + 600_000 }, guardians: [{ gid: row!.id, kind: "telegram", chatId: 5001, lang: "en" }] });
    return { gid: row!.id };
  }
  const press = (gid: string, chat = 5001, session = SESSION) => ({
    update_id: 9, callback_query: { id: "cbq1", from: { id: chat, is_bot: false }, message: { message_id: 3, chat: { id: chat, type: "private" } }, data: callbackDataFor(session, gid) },
  });
  it("asks the station to hang up when the guardian row matches the pressing chat", async () => {
    const { gid } = await live();
    fx.rooms.onlineStations.add(liveRoom(STATION));
    const reply = await replyOf(await hook(press(gid)));
    expect(reply).toMatchObject({ method: "answerCallbackQuery", callback_query_id: "cbq1" });
    expect(reply.text).toContain("We asked Amma to hang up");
    expect(fx.rooms.calls).toContain(`hangup:${liveRoom(STATION)}:${gid}`);
  });
  it("answers station offline when no station socket is open, and expired for an old session", async () => {
    const { gid } = await live();
    expect((await replyOf(await hook(press(gid)))).text).toContain("not on a call");
    expect((await replyOf(await hook(press(gid, 5001, "sess-old-0000000")))).text).toContain("no longer valid");
  });
  it("sends nothing to any room when the guardian row is missing or the chat differs", async () => {
    const { gid } = await live();
    const before = fx.rooms.calls.length;
    await hook(press(gid, 5002));
    await hook(press("nobody000000"));
    await hook(press(gid.replace(/.$/, "Z")));
    expect(fx.rooms.calls.length).toBe(before);
    const answer = await replyOf(await hook(press(gid, 5002)));
    expect(answer).toMatchObject({ method: "answerCallbackQuery" });
    expect(answer.text).toBeUndefined();
  });
  it("a deleted guardian's button does nothing", async () => {
    const { gid } = await live();
    await fx.deps.repo.deleteChat(5001);
    const before = fx.rooms.calls.length;
    await hook(press(gid));
    expect(fx.rooms.calls.length).toBe(before);
  });
});
describe("logs (R18.3)", () => {
  it("never write an update body, a chat id or caller text", async () => {
    const spies = [vi.spyOn(console, "log"), vi.spyOn(console, "warn"), vi.spyOn(console, "error"), vi.spyOn(console, "info")];
    await hook(msg(`/start ${await code()}`, 123456789));
    await hook(msg("/stop", 123456789));
    await hook("{broken 123456789");
    await hook(msg("secret words 123456789", 123456789));
    await hook(msg("x", 1), "wrong-secret");
    const written = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    for (const secret of ["123456789", "secret words", SECRET]) expect(written).not.toContain(secret);
    vi.restoreAllMocks();
  });
});
