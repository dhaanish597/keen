import { describe, expect, it, vi } from "vitest";
import worker, { SessionRoom } from "../../../src/index.ts";
// The Worker entry (src/index.ts) imports the Durable Object class, so only workerd can load it.
// These tests run its default export with a recording D1 stub: no real database is touched.
type Sql = { sql: string; args: unknown[] };
function recordingDb(changes: number): { db: D1Database; calls: Sql[] } {
  const calls: Sql[] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: (...args: unknown[]) => ({
        run: async () => {
          calls.push({ sql, args });
          return { meta: { changes } };
        },
      }),
    }),
  };
  return { db: db as unknown as D1Database, calls };
}
async function runScheduled(scheduledTime: number, changes = 2): Promise<Sql[]> {
  const { db, calls } = recordingDb(changes);
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException: vi.fn() };
  const controller = { scheduledTime, cron: "0 3 * * *", noRetry: vi.fn() };
  await worker.scheduled(controller as unknown as ScheduledController, { DB: db } as unknown as Env, ctx as unknown as ExecutionContext);
  await Promise.all(pending);
  return calls;
}
describe("Worker entry", () => {
  it("exports the SessionRoom Durable Object class", () => {
    expect(typeof SessionRoom).toBe("function");
  });
  it("runs the three daily cleanups on the cron, none with caller content", async () => {
    const calls = await runScheduled(1_800_000_000_000);
    const sql = calls.map((c) => c.sql);
    expect(sql).toHaveLength(3);
    expect(sql.some((s) => s.includes("rate_limits"))).toBe(true);
    expect(sql.some((s) => s.includes("pairing_codes"))).toBe(true);
    expect(sql.some((s) => /tombstone/i.test(s))).toBe(true);
  });
  it("passes the scheduled time to the counter and pairing-code cleanups", async () => {
    const calls = await runScheduled(1_800_000_000_000);
    const limited = calls.find((c) => c.sql.includes("rate_limits"));
    const codes = calls.find((c) => c.sql.includes("pairing_codes"));
    expect(limited?.args).toEqual([1_800_000_000_000]);
    expect(codes?.args).toEqual([1_800_000_000_000]);
  });
  it("answers the health route through the default fetch handler", async () => {
    const res = await worker.fetch(new Request("https://keen.example/api/health"), {} as Env, {} as ExecutionContext);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });
});
