import { afterEach, describe, expect, it, vi } from "vitest";
import { LabResponseSchema, OUTCOMES } from "../src/ai/engine-ai.ts";
import { createApp } from "../src/app.ts";
import { createMemoryCounterStore } from "../src/limits/memory-counter-store.ts";
import { summarise } from "../src/telemetry/summary.ts";
import type { TelemetryRow } from "../src/telemetry/rows.ts";
import { migratedD1 } from "./support/sqlite-d1.ts";
afterEach(() => vi.restoreAllMocks());
const NOW = Date.UTC(2026, 10, 29, 12);
const HOUR = 3_600_000;
const row = (over: Partial<TelemetryRow> = {}): TelemetryRow => ({
  ts: NOW - 1000, route: "analyze", provider: "groq", model: "m", latencyMs: 100, ok: true, degraded: false, retry: false, outcome: "ok", ...over,
});
describe("summarise", () => {
  it("R9.1 counts calls, ok, retries and outcomes per provider", () => {
    const out = summarise(
      [
        row(),
        row({ ok: false, outcome: "timeout" }),
        row({ retry: true, outcome: "ok" }),
        row({ provider: "workers_ai", ok: false, outcome: "rate_limited" }),
      ],
      NOW,
    );
    expect(out.providers.groq).toMatchObject({ calls: 3, ok: 2, retries: 1, outcomes: { ok: 2, timeout: 1, rate_limited: 0, schema_error: 0, http_error: 0 } });
    expect(out.providers.workers_ai).toMatchObject({ calls: 1, ok: 0, retries: 0, outcomes: { rate_limited: 1 } });
  });
  it("R9.1 reports nearest-rank p50 and p95 latency", () => {
    const rows = Array.from({ length: 20 }, (_, i) => row({ latencyMs: (i + 1) * 100 }));
    expect(summarise(rows, NOW).providers.groq).toMatchObject({ p50Ms: 1000, p95Ms: 1900 });
    expect(summarise([row({ latencyMs: 777 })], NOW).providers.groq).toMatchObject({ p50Ms: 777, p95Ms: 777 });
  });
  it("R9.1 gives null percentiles and zero counts for a provider with no rows", () => {
    const out = summarise([], NOW);
    expect(out.providers.lexicon).toEqual({ calls: 0, ok: 0, retries: 0, outcomes: Object.fromEntries(OUTCOMES.map((o) => [o, 0])), p50Ms: null, p95Ms: null });
    expect(out).toMatchObject({ ok: true, windowHours: 24, degradedResponses: 0, totalResponses: 0 });
  });
  it("R9.1 ignores rows older than 24 hours", () => {
    const out = summarise([row({ ts: NOW - 24 * HOUR - 1 }), row({ ts: NOW - 24 * HOUR })], NOW);
    expect(out.providers.groq.calls).toBe(1);
  });
  it("counts one response per answer: an ok model row or a lexicon row", () => {
    const rows = [
      row(), // answered by groq
      row({ ok: false, outcome: "schema_error" }), // failed attempt, then repaired:
      row({ retry: true }), // answered after repair
      row({ provider: "workers_ai", ok: false, outcome: "timeout" }), // failed...
      row({ provider: "lexicon", model: "none", ok: false, degraded: true, outcome: "timeout" }), // ...lexicon-only
    ];
    const out = summarise(rows, NOW);
    expect(out.totalResponses).toBe(3);
    expect(out.degradedResponses).toBe(1);
  });
  it("is accepted by LabResponseSchema and does not change its input", () => {
    const rows = [row(), row({ provider: "lexicon", model: "none", ok: false, degraded: true })];
    const snapshot = JSON.stringify(rows);
    expect(LabResponseSchema.safeParse(summarise(rows, NOW)).success).toBe(true);
    expect(JSON.stringify(rows)).toBe(snapshot);
  });
});
describe("GET /api/lab", () => {
  const env = (db: D1Database): Env => ({ APP_VERSION: "0", DB: db, LINK_HMAC_KEY: "k".repeat(32) }) as unknown as Env;
  async function setup(rows = 3) {
    const { db, raw } = await migratedD1();
    const insert = raw.prepare("INSERT INTO telemetry (ts, route, provider, model, latency_ms, ok, degraded, retry, outcome) VALUES (?1,'analyze','groq','m',?2,1,0,0,'ok')");
    raw.exec("BEGIN");
    for (let i = 0; i < rows; i += 1) insert.run(NOW - 1000, 50 + (i % 100));
    raw.exec("COMMIT");
    const store = createMemoryCounterStore();
    const app = createApp({ now: () => NOW, counterStore: () => store });
    return { db, raw, app };
  }
  const get = (app: ReturnType<typeof createApp>, db: D1Database, ip = "203.0.113.5") =>
    app.request("/api/lab", { headers: { "cf-connecting-ip": ip } }, env(db));
  it("R9.1 answers a body that LabResponseSchema accepts", async () => {
    const { db, app } = await setup();
    const res = await get(app, db);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(LabResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ providers: { groq: { calls: 3, ok: 3 } } });
  });
  it("R9.2 reads at most 5,000 telemetry rows", async () => {
    const { db, app } = await setup(5200);
    const body = (await (await get(app, db)).json()) as { providers: { groq: { calls: number } } };
    expect(body.providers.groq.calls).toBe(5000);
  });
  it("R9.3 answers 429 after 60 requests from one client in an hour, and not for another client", async () => {
    const { db, app } = await setup();
    for (let i = 0; i < 60; i += 1) expect((await get(app, db)).status).toBe(200);
    const limited = await get(app, db);
    expect(limited.status).toBe(429);
    const body = (await limited.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error.length).toBeGreaterThan(10);
    expect((await get(app, db, "198.51.100.7")).status).toBe(200);
  });
  it("answers a calm 503 when D1 fails, without the error text", async () => {
    const { db, raw, app } = await setup();
    raw.exec("DROP TABLE telemetry");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await get(app, db);
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(text).toContain('"ok":false');
    expect(text).not.toMatch(/telemetry|SQLITE|no such table/i);
  });
  it("answers 503 when no HMAC key is configured, never storing a raw address", async () => {
    const { db, app } = await setup();
    const res = await app.request("/api/lab", { headers: { "cf-connecting-ip": "203.0.113.5" } }, { APP_VERSION: "0", DB: db } as unknown as Env);
    expect(res.status).toBe(503);
  });
});
