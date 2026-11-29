// D1 counters. Each check is one atomic upsert: the row is created at 1, or incremented only while
// below the limit, and RETURNING gives a row only when the check was admitted. If any check in the
// batch is refused, the ones that were counted are undone, so a refused batch counts nothing.
import type { CounterStore, LimitCheck } from "./counter-store.ts";
const UPSERT = `INSERT INTO rate_limits (key, window_start, count, expires_at)
  SELECT ?1, ?2, 1, ?4 WHERE ?3 > 0
  ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1 WHERE count < ?3
  RETURNING count`;
const UNDO = "UPDATE rate_limits SET count = count - 1 WHERE key = ?1 AND window_start = ?2 AND count > 0";
const SWEEP = "DELETE FROM rate_limits WHERE key = ?1 AND window_start = ?2 AND count <= 0";
async function undo(db: D1Database, counted: readonly LimitCheck[]): Promise<void> {
  if (counted.length === 0) return;
  await db.batch(
    counted.flatMap((c) => [db.prepare(UNDO).bind(c.key, c.windowStart), db.prepare(SWEEP).bind(c.key, c.windowStart)]),
  );
}
export function createD1CounterStore(db: D1Database): CounterStore {
  return {
    async tryConsume(checks) {
      if (checks.length === 0) return [];
      const results = await db.batch(
        checks.map((c) => db.prepare(UPSERT).bind(c.key, c.windowStart, c.limit, c.expiresAt)),
      );
      const counted = checks.filter((_, i) => (results[i]?.results.length ?? 0) > 0);
      const admitted = counted.length === checks.length;
      if (!admitted) await undo(db, counted);
      return checks.map(() => admitted);
    },
  };
}
