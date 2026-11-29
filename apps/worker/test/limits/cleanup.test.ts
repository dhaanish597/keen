import { describe, expect, it, vi } from "vitest";
import { cleanupRateLimits } from "../../src/limits/cleanup.ts";
import { migratedD1 } from "../support/sqlite-d1.ts";
const NOW = 1_700_000_000_000;
describe("cleanupRateLimits", () => {
  it("R6.7 deletes only rows whose expires_at has passed", async () => {
    const { db, raw } = await migratedD1();
    const insert = raw.prepare("INSERT INTO rate_limits (key, window_start, count, expires_at) VALUES (?1, ?2, 1, ?3)");
    insert.run("old", 0, NOW - 1);
    insert.run("edge", 0, NOW);
    insert.run("live", 0, NOW + 1);
    insert.run("session", 0, NOW + 2 * 86_400_000);
    expect(await cleanupRateLimits(db, NOW)).toBe(2);
    const left = raw.prepare("SELECT key FROM rate_limits ORDER BY key").all().map((r) => r["key"]);
    expect(left).toEqual(["live", "session"]);
  });
  it("deletes nothing from an empty table", async () => {
    const { db } = await migratedD1();
    expect(await cleanupRateLimits(db, NOW)).toBe(0);
  });
  it("does not touch telemetry", async () => {
    const { db, raw } = await migratedD1();
    raw.prepare("INSERT INTO telemetry (ts, route, provider, model, latency_ms, ok, degraded, retry, outcome) VALUES (1,'analyze','groq','m',1,1,0,0,'ok')").run();
    await cleanupRateLimits(db, NOW);
    expect(raw.prepare("SELECT count(*) AS n FROM telemetry").get()).toEqual({ n: 1 });
  });
  it("lets a database error reach the caller", async () => {
    const db = { prepare: () => ({ bind: () => ({ run: vi.fn().mockRejectedValue(new Error("d1 down")) }) }) } as unknown as D1Database;
    await expect(cleanupRateLimits(db, NOW)).rejects.toThrow("d1 down");
  });
});
