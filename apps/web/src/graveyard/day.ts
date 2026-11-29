// The calendar day in India (UTC+05:30), the only date a tombstone carries (replay-graveyard 7.2).
// The Worker checks it is within one day of its own clock, so this must use the same offset.
const INDIA_OFFSET_MS = 19_800_000;

export const indiaDay = (nowMs: number): string => new Date(nowMs + INDIA_OFFSET_MS).toISOString().slice(0, 10);
