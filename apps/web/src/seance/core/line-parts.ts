// Display only: cuts one already-redacted transcript line into the pieces the tape draws. A redaction token
// ([NUM], [UPI], ...) is its own piece so it can be drawn as a bar; a stage-4 pressure phrase (D55) marks the
// pieces inside its span. The words are never changed: joining `text` of every piece gives the line back.
import type { Span } from "./pressure-spans.ts";
export type LinePart = Readonly<{ text: string; token: boolean; pressure: boolean }>;
const TOKEN = /\[(?:NUM|CARD|EMAIL|IFSC|PAN|UPI)\]/g;
function cuts(text: string, span: Span | undefined): readonly number[] {
  const points = new Set<number>([0, text.length]);
  for (const hit of text.matchAll(TOKEN)) { points.add(hit.index); points.add(hit.index + hit[0].length); }
  if (span !== undefined) { points.add(Math.max(0, span.start)); points.add(Math.min(text.length, span.end)); }
  return [...points].sort((a, b) => a - b);
}
export function lineParts(text: string, span?: Span): readonly LinePart[] {
  const points = cuts(text, span);
  const parts: LinePart[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [from, to] = [points[i] as number, points[i + 1] as number];
    const piece = text.slice(from, to);
    parts.push({ text: piece, token: /^\[(?:NUM|CARD|EMAIL|IFSC|PAN|UPI)\]$/.test(piece), pressure: span !== undefined && from >= span.start && to <= span.end });
  }
  return parts;
}
