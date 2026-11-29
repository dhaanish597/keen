// The time shown beside a transcript line. The station stamps a line with its clock (epoch ms), so that reads as
// a clock time; a small value (a Replay offset) reads as minutes and seconds. Digits are always ASCII, for the mono face.
const EPOCH_FLOOR_MS = 100_000_000_000;
const two = (n: number): string => String(n).padStart(2, "0");
export function lineTime(t: number): string {
  if (!Number.isFinite(t) || t < 0) return "--:--";
  if (t < EPOCH_FLOOR_MS) {
    const s = Math.floor(t / 1000);
    return `${two(Math.floor(s / 60))}:${two(s % 60)}`;
  }
  const d = new Date(t);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}
