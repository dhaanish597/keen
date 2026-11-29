// Daily cron (replay-graveyard 8.4): a pending tombstone nobody approved is dropped after 30 days.
// Approved rows stay. The cutoff is a call day in India time, the same day the rows carry.
import { indiaDay } from "./day.ts";
import { createTombstoneRepo } from "./repo.ts";
export const PENDING_TTL_DAYS = 30;
const DAY_MS = 86_400_000;
/** Deletes pending rows whose call day is more than `PENDING_TTL_DAYS` before today. Returns how many. */
export function cleanupPendingTombstones(db: D1Database, nowMs: number): Promise<number> {
  return createTombstoneRepo(db).deletePendingBefore(indiaDay(nowMs - PENDING_TTL_DAYS * DAY_MS));
}
