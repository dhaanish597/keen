// The calendar day in India (UTC+05:30). A tombstone carries only a day, never a time of day.
const INDIA_OFFSET_MS = 19_800_000;
const DAY_MS = 86_400_000;
const DAY_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function indiaDay(nowMs: number): string {
  return new Date(nowMs + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}
function dayNumber(day: string): number | null {
  const match = DAY_SHAPE.exec(day);
  if (match === null) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const ms = Date.UTC(year, month - 1, date);
  const back = new Date(ms).toISOString().slice(0, 10);
  return back === day ? ms / DAY_MS : null;
}
/** True when `day` is a real date within one day of today in India. */
export function dayWithinOne(day: string, nowMs: number): boolean {
  const given = dayNumber(day);
  const today = dayNumber(indiaDay(nowMs));
  return given !== null && today !== null && Math.abs(given - today) <= 1;
}
