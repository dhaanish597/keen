import { LAB_WINDOW_MS } from "./summary.ts";
import type { TelemetryRow } from "./rows.ts";
// Requirement 9.2: one request never reads more than this many rows.
export const LAB_ROW_CAP = 5000;
const SELECT = `SELECT ts, route, provider, model, latency_ms, ok, degraded, retry, outcome
  FROM telemetry WHERE ts >= ?1 ORDER BY ts DESC LIMIT ?2`;
// The table's CHECK constraints already guarantee valid values, so rows are mapped, not re-parsed
// (a zod parse of 5,000 rows would not fit the free plan's CPU budget).
export async function readRecentTelemetry(db: D1Database, now: number): Promise<readonly TelemetryRow[]> {
  const { results } = await db.prepare(SELECT).bind(now - LAB_WINDOW_MS, LAB_ROW_CAP).all<Record<string, unknown>>();
  return results.map((r) => ({
    ts: Number(r["ts"]),
    route: "analyze",
    provider: r["provider"] as TelemetryRow["provider"],
    model: String(r["model"]),
    latencyMs: Number(r["latency_ms"]),
    ok: Number(r["ok"]) === 1,
    degraded: Number(r["degraded"]) === 1,
    retry: Number(r["retry"]) === 1,
    outcome: r["outcome"] as TelemetryRow["outcome"],
  }));
}
