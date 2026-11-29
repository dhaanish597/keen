// P59 (R7.4-R7.6): no request content reaches a log, with provider and D1 failures injected.
import { afterEach, beforeAll, describe, expect, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { LogEventSchema } from "../src/log.ts";
import { createMemoryCounterStore } from "../src/limits/memory-counter-store.ts";
import { signStationCredential } from "../src/signing/credentials.ts";
import { signToken } from "../src/signing/tokens.ts";
import { fc, test } from "../../../packages/engine/test/ai/fc.ts";
import { KEY, makeEnv } from "./policy/helpers.ts";
import { markerArb, sampleArb, toRequest } from "./policy/gen.ts";

const METHODS = ["debug", "info", "log", "warn", "error"] as const;
let lines: string[] = [];
function capture() {
  lines = [];
  for (const m of METHODS) vi.spyOn(console, m).mockImplementation((...args: unknown[]) => void lines.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ")));
}
afterEach(() => vi.restoreAllMocks());
const failures = ["ok", "d1_down", "provider_throws", "provider_garbage"] as const;
let healthy: Env;
beforeAll(async () => { healthy = await makeEnv(); });

function brokenDb(real: D1Database, marker: string): D1Database {
  const boom = () => { throw new Error(`d1 failed while handling ${marker}`); };
  return new Proxy(real, { get: (t, p, r) => (p === "prepare" || p === "batch" || p === "exec" ? boom : (Reflect.get(t, p, r) as unknown)) });
}
function appFor(failure: (typeof failures)[number], marker: string) {
  const fetchFake: typeof fetch = async () => {
    if (failure === "provider_throws") throw new TypeError(`network failed for ${marker}`);
    return new Response(`{"choices":[{"message":{"content":"${marker} not json"}}]}`, { status: failure === "provider_garbage" ? 200 : 500 });
  };
  return createApp({ fetch: fetchFake, counterStore: () => createMemoryCounterStore(), now: () => Date.UTC(2026, 10, 29, 12) });
}

describe("P59 · R7.4-R7.6 no request content reaches a log", () => {
  test.prop([sampleArb, fc.constantFrom(...failures)], { numRuns: 200 })("any route, any injected failure", async (sample, failure) => {
    capture();
    const env = failure === "d1_down" ? ({ ...healthy, DB: brokenDb(healthy.DB, sample.marker) } as Env) : healthy;
    await appFor(failure, sample.marker).request(toRequest(sample), undefined, env);
    expect(lines.join("\n")).not.toContain(sample.marker);
  });

  test.prop([markerArb, fc.constantFrom(...failures)], { numRuns: 60 })("a valid analyze call that reaches the providers and D1", async (marker, failure) => {
    capture();
    const now = Date.UTC(2026, 10, 29, 12);
    const token = await signToken({ sessionId: "Sess_0123456789a", stationId: null, role: "station", gid: null, exp: Math.floor(now / 1000) + 600 }, KEY);
    const env = { ...(failure === "d1_down" ? { ...healthy, DB: brokenDb(healthy.DB, marker) } : healthy), GROQ_API_KEY: "gsk_test", AI: { run: async () => { throw new Error(`ai failed ${marker}`); } } } as unknown as Env;
    const body = JSON.stringify({ lang: "en", window: [{ id: "u1", t: 0, text: `this is the ${marker} branch` }] });
    const res = await appFor(failure, marker).request(new Request("https://keen.test/api/analyze", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body }), undefined, env);
    expect([200, 429, 500, 503]).toContain(res.status);
    expect(lines.join("\n")).not.toContain(marker);
    expect(await res.text()).not.toContain(marker);
  });

  // Valid bodies and credentials, so the request gets past parsing and the injected D1 failure is
  // actually raised inside a handler (this is the path the old `error.message` log leaked on).
  test.prop([markerArb, fc.constantFrom("stations", "pair", "me", "codes", "live", "seance")], { numRuns: 60 })("a request that reaches D1 while D1 is down", async (marker, which) => {
    capture();
    const station = await signStationCredential("Stat_0123456789a", KEY);
    const nickname = marker.slice(0, 24);
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
      new Request(`https://keen.test${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    const requests: Record<typeof which, Request> = {
      stations: post("/api/stations", { nickname, lang: "en" }),
      pair: post("/api/pair", { code: marker, lang: "en" }),
      me: new Request("https://keen.test/api/stations/me", { headers: { authorization: `Bearer ${station}` } }),
      codes: post("/api/stations/me/pairing-codes", {}, { authorization: `Bearer ${station}` }),
      live: new Request("https://keen.test/api/guardian/live", { headers: { authorization: `Bearer ${marker}` } }),
      seance: new Request("https://keen.test/api/seance/status", { headers: { authorization: `Bearer ${marker}` } }),
    };
    const env = { ...healthy, DB: brokenDb(healthy.DB, marker) } as Env;
    const res = await createApp().request(requests[which], undefined, env);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(lines.join("\n")).not.toContain(marker);
    expect(await res.text()).not.toContain(marker);
  });

  test.prop([sampleArb], { numRuns: 100 })("every line written by log() parses with LogEventSchema", async (sample) => {
    capture();
    await createApp().request(toRequest(sample), undefined, { ...healthy, LINK_HMAC_KEY: undefined } as unknown as Env);
    for (const line of lines.filter((l) => l.startsWith("{"))) expect(LogEventSchema.safeParse(JSON.parse(line)).success).toBe(true);
  });
});
