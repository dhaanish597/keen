import { afterEach, describe, expect, it, vi } from "vitest";
import type { Attempt } from "../../src/ai/types.ts";
import { toTelemetryRows, writeTelemetry } from "../../src/telemetry/index.ts";
import { migratedD1 } from "../support/sqlite-d1.ts";
const attempt = (over: Partial<Attempt> = {}): Attempt => ({
  provider: "groq", model: "openai/gpt-oss-20b", latencyMs: 812, ok: true, degraded: false, retry: false, outcome: "ok", ...over,
});
afterEach(() => vi.restoreAllMocks());
describe("toTelemetryRows", () => {
  it("R7.2 makes one row per attempt, carrying its outcome and retry flag", () => {
    const rows = toTelemetryRows(
      [attempt({ ok: false, outcome: "schema_error" }), attempt({ retry: true }), attempt({ provider: "lexicon", model: "none", ok: false, degraded: true, outcome: "schema_error" })],
      1_700_000_000_000,
    );
    expect(rows).toEqual([
      { ts: 1_700_000_000_000, route: "analyze", provider: "groq", model: "openai/gpt-oss-20b", latencyMs: 812, ok: false, degraded: false, retry: false, outcome: "schema_error" },
      { ts: 1_700_000_000_000, route: "analyze", provider: "groq", model: "openai/gpt-oss-20b", latencyMs: 812, ok: true, degraded: false, retry: true, outcome: "ok" },
      { ts: 1_700_000_000_000, route: "analyze", provider: "lexicon", model: "none", latencyMs: 812, ok: false, degraded: true, retry: false, outcome: "schema_error" },
    ]);
  });
  it("R7.1 carries nothing but the listed fields", () => {
    const [row] = toTelemetryRows([{ ...attempt(), text: "caller words", ip: "1.2.3.4" } as Attempt], 5);
    expect(Object.keys(row ?? {}).sort()).toEqual(["degraded", "latencyMs", "model", "ok", "outcome", "provider", "retry", "route", "ts"]);
  });
});
describe("writeTelemetry", () => {
  it("R7.2 inserts one D1 row per telemetry row, with booleans as 0 and 1", async () => {
    const { db, raw } = await migratedD1();
    await writeTelemetry(db, toTelemetryRows([attempt({ outcome: "timeout", ok: false }), attempt({ provider: "lexicon", model: "none", degraded: true, ok: false, outcome: "timeout" })], 42));
    expect(raw.prepare("SELECT ts, route, provider, model, latency_ms, ok, degraded, retry, outcome FROM telemetry ORDER BY id").all()).toEqual([
      { ts: 42, route: "analyze", provider: "groq", model: "openai/gpt-oss-20b", latency_ms: 812, ok: 0, degraded: 0, retry: 0, outcome: "timeout" },
      { ts: 42, route: "analyze", provider: "lexicon", model: "none", latency_ms: 812, ok: 0, degraded: 1, retry: 0, outcome: "timeout" },
    ]);
  });
  it("makes no database call for no rows", async () => {
    const batch = vi.fn();
    await writeTelemetry({ prepare: vi.fn(), batch } as unknown as D1Database, []);
    expect(batch).not.toHaveBeenCalled();
  });
  it("R7.3 logs telemetry_failed and does not throw when D1 fails, and logs no row content", async () => {
    const { db, raw } = await migratedD1();
    raw.exec("DROP TABLE telemetry");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(writeTelemetry(db, toTelemetryRows([attempt()], 1))).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(error.mock.calls[0]);
    expect(logged).toContain("telemetry_failed");
    expect(logged).not.toContain("gpt-oss");
  });
  it("R7.3 logs telemetry_failed for a row that breaks the schema, writing nothing", async () => {
    const { db, raw } = await migratedD1();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = { ...toTelemetryRows([attempt()], 1)[0]!, outcome: "exploded" } as never;
    await writeTelemetry(db, [bad]);
    expect(error).toHaveBeenCalledTimes(1);
    expect(raw.prepare("SELECT count(*) AS n FROM telemetry").get()).toEqual({ n: 0 });
  });
});
