// Daily cron: remove counters whose window has ended (requirement 6.7). Returns the rows deleted.
export async function cleanupRateLimits(db: D1Database, now: number): Promise<number> {
  const result = await db.prepare("DELETE FROM rate_limits WHERE expires_at <= ?1").bind(now).run();
  return result.meta.changes;
}
