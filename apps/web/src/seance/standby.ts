// The standby schedule for a paired browser (seance-view R2.1, R2.4, D24). Pure: the page passes the
// keys, when each was last polled, the time and whether it is visible.
import type { StoredGuardian } from "../switchboard/guardian-store.ts";
export const LIVE_POLL_MS = 20_000;
export const MAX_STATIONS_PER_BROWSER = 3;
/** Station ids due for a `GET /api/guardian/live` now: none while hidden, one per key per 20 s. */
export function nextPolls(
  keys: readonly StoredGuardian[], last: Readonly<Record<string, number>>, now: number, visible: boolean,
): readonly string[] {
  if (!visible) return [];
  return keys.slice(0, MAX_STATIONS_PER_BROWSER).map((k) => k.stationId).filter((id) => {
    const at = last[id];
    return at === undefined || now - at >= LIVE_POLL_MS;
  });
}
export type PollResult = "live" | "idle" | "unauthorized" | "failed";
/** A 401 means the guardian was unpaired: the key goes, and the page says so. */
export function afterPoll(
  keys: readonly StoredGuardian[], stationId: string, result: PollResult,
): Readonly<{ keys: readonly StoredGuardian[]; unpaired: boolean }> {
  if (result !== "unauthorized") return { keys, unpaired: false };
  return { keys: keys.filter((k) => k.stationId !== stationId), unpaired: true };
}
