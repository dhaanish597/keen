// One redaction pass over a window: identifiers per text, then digit runs measured on the
// texts joined with one space, then each run's token written back into the texts it touches.
import { REDACTION_CONFIG } from "./config.ts";
import { replaceIdentifiers } from "./identifiers.ts";
import { classifyRun, groupRuns, type DigitRun, type RunToken } from "./runs.ts";
import { scanUnits } from "./units.ts";

interface Range {
  readonly start: number;
  readonly end: number;
}

interface Piece extends Range {
  readonly token: RunToken;
}

function textRanges(texts: readonly string[]): readonly Range[] {
  const ranges: Range[] = [];
  let offset = 0;
  for (const text of texts) {
    ranges.push({ start: offset, end: offset + text.length });
    offset += text.length + 1; // the joining space
  }
  return ranges;
}

// The part of a run inside each text, from the first to the last unit that falls in it.
// A unit that straddles a boundary ("ninety" | "eight") counts in both texts.
function clipRun(run: DigitRun, ranges: readonly Range[], from: number): Map<number, Range> {
  const clipped = new Map<number, Range>();
  let first = from;
  for (const unit of run.units) {
    while (first < ranges.length && (ranges[first]?.end ?? 0) <= unit.start) first += 1;
    for (let at = first; at < ranges.length && (ranges[at]?.start ?? 0) < unit.end; at += 1) {
      const range = ranges[at];
      if (range === undefined) break;
      const start = Math.max(unit.start, range.start);
      const end = Math.min(unit.end, range.end);
      if (start >= end) continue;
      const seen = clipped.get(at);
      clipped.set(at, { start: Math.min(seen?.start ?? start, start), end: Math.max(seen?.end ?? end, end) });
    }
  }
  return clipped;
}

function collectPieces(texts: readonly string[]): readonly (readonly Piece[])[] {
  const ranges = textRanges(texts);
  const joined = texts.join(" ");
  const pieces: Piece[][] = texts.map(() => []);
  let from = 0;
  for (const run of groupRuns(joined, scanUnits(joined, REDACTION_CONFIG))) {
    const token = classifyRun(run, REDACTION_CONFIG);
    if (token === null) continue;
    for (const [index, part] of clipRun(run, ranges, from)) {
      const base = ranges[index]?.start ?? 0;
      pieces[index]?.push({ start: part.start - base, end: part.end - base, token });
      from = Math.max(from, index);
    }
  }
  return pieces;
}

function splice(text: string, pieces: readonly Piece[]): string {
  if (pieces.length === 0) return text;
  const parts: string[] = [];
  let cursor = 0;
  for (const piece of pieces) {
    parts.push(text.slice(cursor, piece.start), piece.token);
    cursor = piece.end;
  }
  parts.push(text.slice(cursor));
  return parts.join("");
}

export function windowPass(texts: readonly string[]): readonly string[] {
  const stage1 = texts.map(replaceIdentifiers);
  const pieces = collectPieces(stage1);
  return stage1.map((text, index) => splice(text, pieces[index] ?? []));
}
