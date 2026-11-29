// The séance transcript: only text received from the room, redacted again, merged by id, ordered by
// `t` then arrival, capped at 200 lines (seance-view R5.1, R5.3, property P37). Pure.
import { redact } from "@keen/engine";
export const SEANCE_LINES_MAX = 200;
export type Line = Readonly<{ id: string; t: number; seq: number; text: string }>;
export type Incoming = Readonly<{ id: string; t: number; text: string }>;
export type Merged = Readonly<{ lines: readonly Line[]; nextSeq: number }>;
const byTime = (a: Line, b: Line): number => a.t - b.t || a.seq - b.seq;
/** Keeps the first copy of each id. Text is `redact(text)`, so a number that slipped through is hidden again. */
export function mergeLines(lines: readonly Line[], incoming: readonly Incoming[], seq: number): Merged {
  const seen = new Set(lines.map((line) => line.id));
  const added: Line[] = [];
  let next = seq;
  for (const u of incoming) {
    if (seen.has(u.id)) continue;
    seen.add(u.id);
    added.push({ id: u.id, t: u.t, seq: next, text: redact(u.text) });
    next += 1;
  }
  if (added.length === 0) return { lines, nextSeq: seq };
  const sorted = [...lines, ...added].sort(byTime);
  return { lines: sorted.slice(-SEANCE_LINES_MAX), nextSeq: next };
}
