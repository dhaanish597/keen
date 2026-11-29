import { TelemetryRowSchema } from "./rows.ts";
import { errorKind, log } from "../log.ts";
import type { TelemetryRow } from "./rows.ts";
const INSERT = `INSERT INTO telemetry (ts, route, provider, model, latency_ms, ok, degraded, retry, outcome)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`;
const bit = (value: boolean): number => (value ? 1 : 0);
// Writes the rows in one batch. A failure is logged as `telemetry_failed` with no content and never
// thrown: the analyze response must not depend on telemetry (requirement 7.3).
export async function writeTelemetry(db: D1Database, rows: readonly TelemetryRow[]): Promise<void> {
  if (rows.length === 0) return;
  try {
    const valid = rows.map((row) => TelemetryRowSchema.parse(row));
    await db.batch(
      valid.map((r) =>
        db.prepare(INSERT).bind(r.ts, r.route, r.provider, r.model, r.latencyMs, bit(r.ok), bit(r.degraded), bit(r.retry), r.outcome),
      ),
    );
  } catch (error) {
    log({ event: "telemetry_failed", route: "analyze", kind: errorKind(error) });
  }
}
