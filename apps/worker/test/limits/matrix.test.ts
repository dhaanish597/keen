// ops-hardening 4.2 (R4.1, R4.2): one route test per limit. For each name in ALL_LIMITS, exactly N
// requests are admitted and the next is refused with the calm sentence. Time is frozen so a
// window boundary cannot fall in the middle of a test.
import { LOCALES } from "@keen/engine/switchboard";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.ts";
import { ALL_LIMITS, type LimitName } from "../../src/limits/all-limits.ts";
import { signToken } from "../../src/signing/tokens.ts";
import { KEY, makeEnv } from "../policy/helpers.ts";

const START = Date.UTC(2026, 10, 29, 12, 0, 30);
const IP = "203.0.113.50";
const RATE_LIMITED = LOCALES.en["api.error.rate_limited"];
let now = START;
beforeEach(() => { now = START; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(START); });
afterEach(() => vi.useRealTimers());
const tick = (ms: number) => { now += ms; vi.setSystemTime(now); };
const fakeRooms = { getByName: () => ({ init: async () => undefined, addGuardian: async () => undefined, removeGuardian: async () => undefined }) };
const groq = async () => Response.json({ choices: [{ message: { content: JSON.stringify({ signals: [] }) } }] });
const makeApp = () => createApp({ now: () => now, fetch: groq as typeof fetch });
const envFor = (over: Record<string, unknown> = {}) => makeEnv({ SESSION_ROOM: fakeRooms, GROQ_API_KEY: "gsk_test", ...over });
type Sent = Readonly<{ status: number; error?: string; body?: unknown }>;
async function send(app: ReturnType<typeof makeApp>, env: Env, method: string, path: string, init: { ip?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<Sent> {
  const headers = { "cf-connecting-ip": init.ip ?? IP, ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...init.headers };
  const res = await app.request(path, { method, headers, body: init.body === undefined ? null : JSON.stringify(init.body) }, env);
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return { status: res.status, ...(body?.error !== undefined ? { error: body.error } : {}), body };
}
async function admitted(n: number, call: (i: number) => Promise<Sent>, ok: (s: Sent) => boolean): Promise<Sent> {
  for (let i = 0; i < n; i += 1) {
    const s = await call(i);
    if (!ok(s)) throw new Error(`request ${i + 1} of ${n} was refused: ${s.status}`);
  }
  return call(n);
}
const station = (sessionId: string) => signToken({ sessionId, stationId: null, role: "station", gid: null, exp: Math.floor(START / 1000) + 3600 }, KEY);
const window1 = { lang: "en", window: [{ id: "u1", t: 0, text: "hello there" }] };
const analyze = async (app: ReturnType<typeof makeApp>, env: Env, sessionId: string, ip = IP): Promise<Sent> =>
  send(app, env, "POST", "/api/analyze", { ip, headers: { authorization: `Bearer ${await station(sessionId)}` }, body: window1 });
const notRefused = (s: Sent) => s.status !== 429;
const ADMIN_TOKEN = "matrix-admin-token-0123456789abcdef0123456789abcdef";
const TOMBSTONE = { family: "bank_kyc", maxStage: 5, trail: [1, 3, 5], explanation: ["explain.signal.payment_demand"], lang: "en", day: "2026-11-29", source: "replay" };
const CASES: Record<LimitName, () => Promise<void>> = {
  async analyzePerSessionMinute() {
    const app = makeApp(); const env = await envFor();
    const next = await admitted(ALL_LIMITS.analyzePerSessionMinute.limit, () => analyze(app, env, "Sess_0123456789a"), (s) => s.status === 200);
    expect(next.status).toBe(429);
    expect(next.error).toBe(LOCALES.en["api.error.busy"]);
  },
  async analyzePerIpDay() {
    const app = makeApp(); const env = await envFor({ GROQ_API_KEY: undefined, AI: undefined });
    const perSession = ALL_LIMITS.analyzePerSessionMinute.limit;
    const total = ALL_LIMITS.analyzePerIpDay.limit;
    for (let i = 0; i < total; i += 1) {
      const s = await analyze(app, env, `Sess_${String(Math.floor(i / perSession)).padStart(11, "0")}`);
      if (s.status !== 200) throw new Error(`request ${i + 1} was refused: ${s.status}`);
    }
    const next = await analyze(app, env, "Sess_fffffffffff");
    expect(next.status).toBe(429);
    expect((await analyze(app, env, "Sess_fffffffffff", "203.0.113.99")).status).toBe(200); // another client key is unaffected
  },
  async modelCallsGlobalDay() {
    // A free-tier guard: across all sessions and clients, at most N model calls per UTC day.
    const app = makeApp(); const env = await envFor();
    const total = ALL_LIMITS.modelCallsGlobalDay.limit;
    const perSession = ALL_LIMITS.modelCallsPerSession.limit;
    for (let i = 0; i < total; i += 1) {
      if (i % ALL_LIMITS.analyzePerSessionMinute.limit === 0) tick(60_000);
      const sess = `Sess_${String(Math.floor(i / perSession)).padStart(11, "0")}`;
      const s = await analyze(app, env, sess, `203.0.113.${Math.floor(i / 500) + 1}`);
      if ((s.body as { degraded?: boolean }).degraded !== false) throw new Error(`call ${i + 1} was degraded`);
    }
    const after = await analyze(app, env, "Sess_fffffffffff", "198.51.100.7");
    expect(after.status).toBe(200);
    expect(after.body).toMatchObject({ provider: "lexicon", degraded: true });
  },
  async modelCallsPerSession() {
    const app = makeApp(); const env = await envFor();
    const total = ALL_LIMITS.modelCallsPerSession.limit;
    for (let i = 0; i < total; i += 1) {
      if (i % ALL_LIMITS.analyzePerSessionMinute.limit === 0) tick(60_000);
      const s = await analyze(app, env, "Sess_0123456789a");
      expect(s.status).toBe(200);
      expect(s.body).toMatchObject({ degraded: false });
    }
    const after = await analyze(app, env, "Sess_0123456789a");
    // Past the budget the answer is the on-device word list, not a 429 (ai-signal-layer R6).
    expect(after.status).toBe(200);
    expect(after.body).toMatchObject({ provider: "lexicon", degraded: true });
  },
  async labPerIpHour() {
    const app = makeApp(); const env = await envFor();
    const next = await admitted(ALL_LIMITS.labPerIpHour.limit, () => send(app, env, "GET", "/api/lab"), (s) => s.status === 200);
    expect(next.status).toBe(429);
    expect(next.error).toBe(LOCALES.en["api.error.lab_busy"]);
  },
  async stationsPerIpDay() {
    const app = makeApp(); const env = await envFor();
    const next = await admitted(ALL_LIMITS.stationsPerIpDay.limit, () => send(app, env, "POST", "/api/stations", { body: { nickname: "Amma", lang: "en" } }), (s) => s.status === 200);
    expect(next).toMatchObject({ status: 429, error: RATE_LIMITED });
  },
  async codesPerStationDay() {
    const app = makeApp(); const env = await envFor();
    const made = await send(app, env, "POST", "/api/stations", { body: { nickname: "Amma", lang: "en" } });
    const credential = (made.body as { stationCredential: string }).stationCredential;
    const call = (ip: string) => send(app, env, "POST", "/api/stations/me/pairing-codes", { ip, headers: { authorization: `Bearer ${credential}` } });
    const next = await admitted(ALL_LIMITS.codesPerStationDay.limit, () => call(IP), (s) => s.status === 200);
    expect(next).toMatchObject({ status: 429, error: RATE_LIMITED });
    expect((await call("203.0.113.77")).status).toBe(429); // keyed by station, not by address
  },
  async pairPerIpHour() {
    const app = makeApp(); const env = await envFor();
    const next = await admitted(ALL_LIMITS.pairPerIpHour.limit, () => send(app, env, "POST", "/api/pair", { body: { code: "abc", lang: "en" } }), notRefused);
    expect(next).toMatchObject({ status: 429, error: RATE_LIMITED });
  },
  async sessionsPerIpDay() {
    const app = makeApp(); const env = await envFor();
    const next = await admitted(ALL_LIMITS.sessionsPerIpDay.limit, () => send(app, env, "POST", "/api/sessions", { body: { mode: "demo", lang: "en" } }), (s) => s.status === 200);
    expect(next).toMatchObject({ status: 429, error: RATE_LIMITED });
  },
  async seanceStatusPerIpHour() {
    const app = makeApp(); const env = await envFor();
    const next = await admitted(ALL_LIMITS.seanceStatusPerIpHour.limit, () => send(app, env, "GET", "/api/seance/status", { headers: { authorization: "Bearer nope" } }), notRefused);
    expect(next).toMatchObject({ status: 429, error: RATE_LIMITED });
  },
  async graveyardPerSession() {
    const app = makeApp(); const env = await envFor();
    const authorization = `Bearer ${await station("Sess_0123456789a")}`;
    const call = (i: number) => send(app, env, "POST", "/api/graveyard", { ip: `203.0.113.${100 + i}`, headers: { authorization }, body: TOMBSTONE });
    const next = await admitted(ALL_LIMITS.graveyardPerSession.limit, call, (s) => s.status === 201);
    expect(next).toMatchObject({ status: 429, error: RATE_LIMITED });
  },
  async graveyardPerClientDay() {
    const app = makeApp(); const env = await envFor();
    const call = async (i: number) => send(app, env, "POST", "/api/graveyard", { headers: { authorization: `Bearer ${await station(`Sess_graveyard${String(i).padStart(2, "0")}`)}` }, body: TOMBSTONE });
    const next = await admitted(ALL_LIMITS.graveyardPerClientDay.limit, call, (s) => s.status === 201);
    expect(next).toMatchObject({ status: 429, error: RATE_LIMITED });
  },
  async graveyardAdminPerClientHour() {
    const app = makeApp(); const env = await envFor({ GRAVEYARD_ADMIN_TOKEN: ADMIN_TOKEN });
    const call = () => send(app, env, "GET", "/api/graveyard/pending", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` } });
    const next = await admitted(ALL_LIMITS.graveyardAdminPerClientHour.limit, call, (s) => s.status === 200);
    expect(next).toMatchObject({ status: 429, error: RATE_LIMITED });
  },
};

describe("every limit holds at its boundary (R4.1)", () => {
  it("has a case for every named limit, so a new limit cannot ship untested", () => {
    expect(Object.keys(CASES).sort()).toEqual(Object.keys(ALL_LIMITS).sort());
  });
  for (const name of Object.keys(CASES) as LimitName[]) {
    it(`${name}: ${ALL_LIMITS[name].limit} admitted, the next one refused`, { timeout: 60_000 }, async () => { await CASES[name](); });
  }
});

describe("the numbers in the specs (R4.1)", () => {
  it("match the table", () => {
    const n = (name: LimitName) => ALL_LIMITS[name].limit;
    expect([n("analyzePerSessionMinute"), n("analyzePerIpDay"), n("modelCallsPerSession"), n("labPerIpHour"), n("sessionsPerIpDay"), n("stationsPerIpDay")])
      .toEqual([30, 600, 40, 60, 20, 10]);
  });
});

describe("client keys come from CF-Connecting-IP only (R4.2)", () => {
  it("X-Forwarded-For and similar headers cannot reset or split a counter", async () => {
    const app = makeApp(); const env = await envFor();
    const limit = ALL_LIMITS.sessionsPerIpDay.limit;
    for (let i = 0; i < limit; i += 1) {
      const headers = { "x-forwarded-for": `198.51.100.${i}`, "x-real-ip": `198.51.100.${i}`, forwarded: `for=198.51.100.${i}`, "true-client-ip": `198.51.100.${i}` };
      expect((await send(app, env, "POST", "/api/sessions", { headers, body: { mode: "demo", lang: "en" } })).status).toBe(200);
    }
    const spoofed = await send(app, env, "POST", "/api/sessions", { headers: { "x-forwarded-for": "198.51.100.250" }, body: { mode: "demo", lang: "en" } });
    expect(spoofed.status).toBe(429);
  });

  it("a different CF-Connecting-IP has its own counter", async () => {
    const app = makeApp(); const env = await envFor();
    for (let i = 0; i < ALL_LIMITS.stationsPerIpDay.limit; i += 1) await send(app, env, "POST", "/api/stations", { body: { nickname: "Amma", lang: "en" } });
    expect((await send(app, env, "POST", "/api/stations", { body: { nickname: "Amma", lang: "en" } })).status).toBe(429);
    expect((await send(app, env, "POST", "/api/stations", { ip: "203.0.113.200", body: { nickname: "Amma", lang: "en" } })).status).toBe(200);
  });
});
