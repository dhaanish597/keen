import { describe, expect, it } from "vitest";
import { createSqliteD1, migratedD1, readMigrations } from "./support/sqlite-d1.ts";
const insertTelemetry = `INSERT INTO telemetry (ts, route, provider, model, latency_ms, ok, degraded, retry, outcome)
  VALUES (?1, 'analyze', ?2, 'm', ?3, ?4, 0, 0, ?5)`;
describe("D1 migrations", () => {
  it("R7.1 / R6.4 0001 and 0002 apply in file-name order on an empty database", async () => {
    const names = (await readMigrations()).map((m) => m.name);
    const mine = names.filter((n) => n.startsWith("0001_") || n.startsWith("0002_"));
    expect(mine).toHaveLength(2);
    expect(mine[0]).toMatch(/^0001_telemetry/);
    expect(mine[1]).toMatch(/^0002_rate_limits/);
    const { raw } = await createSqliteD1();
    for (const m of await readMigrations()) expect(() => raw.exec(m.sql)).not.toThrow();
  });
  it("R7.1 telemetry has exactly the listed columns, including outcome", async () => {
    const { raw } = await migratedD1();
    const columns = raw.prepare("PRAGMA table_info(telemetry)").all().map((c) => c["name"]);
    expect(columns).toEqual(["id", "ts", "route", "provider", "model", "latency_ms", "ok", "degraded", "retry", "outcome"]);
  });
  it("R7.4 the outcome CHECK accepts the five outcomes and rejects an unknown one", async () => {
    const { raw } = await migratedD1();
    const insert = raw.prepare(insertTelemetry);
    for (const outcome of ["ok", "timeout", "rate_limited", "schema_error", "http_error"]) {
      expect(() => insert.run(1, "groq", 10, 1, outcome)).not.toThrow();
    }
    expect(() => insert.run(1, "groq", 10, 1, "exploded")).toThrow(/CHECK/i);
  });
  it("rejects an unknown provider, a negative latency and a non-boolean flag", async () => {
    const { raw } = await migratedD1();
    const insert = raw.prepare(insertTelemetry);
    expect(() => insert.run(1, "openai", 10, 1, "ok")).toThrow(/CHECK/i);
    expect(() => insert.run(1, "groq", -1, 1, "ok")).toThrow(/CHECK/i);
    expect(() => insert.run(1, "groq", 10, 2, "ok")).toThrow(/CHECK/i);
  });
  it("the lexicon provider is allowed", async () => {
    const { raw } = await migratedD1();
    expect(() => raw.prepare(insertTelemetry).run(1, "lexicon", 0, 0, "timeout")).not.toThrow();
  });
  it("R6.4 rate_limits has the key, window, count and expiry, keyed by (key, window_start)", async () => {
    const { raw } = await migratedD1();
    const info = raw.prepare("PRAGMA table_info(rate_limits)").all();
    expect(info.map((c) => c["name"])).toEqual(["key", "window_start", "count", "expires_at"]);
    const keyed = info.filter((c) => Number(c["pk"]) > 0).map((c) => c["name"]);
    expect(keyed).toEqual(["key", "window_start"]);
    const indexes = raw.prepare("PRAGMA index_list(rate_limits)").all().map((i) => i["name"]);
    expect(indexes).toContain("rate_limits_expires");
  });
  it("telemetry is indexed by ts", async () => {
    const { raw } = await migratedD1();
    expect(raw.prepare("PRAGMA index_list(telemetry)").all().map((i) => i["name"])).toContain("telemetry_ts");
  });
  it("migrations hold no content columns (no text, caller or ip)", async () => {
    const { raw } = await migratedD1();
    for (const table of ["telemetry", "rate_limits"]) {
      const names = raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => String(c["name"]));
      expect(names.filter((n) => /text|caller|transcript|ip$|body/i.test(n))).toEqual([]);
    }
  });
});
