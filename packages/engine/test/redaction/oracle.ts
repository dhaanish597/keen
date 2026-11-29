// Independent reference measure of the longest digit run in a text. It shares no code with
// src/redaction: it rewrites the text into symbols (D = one denoted digit, S = separator,
// X = anything else) and takes the longest match of D(S*D)*. It reads only the word lists.
import raw from "../../lexicon/redaction.json" with { type: "json" };

interface Piece {
  readonly kind: "tok" | "sep" | "brk";
  readonly text: string;
}

const PIECE = /([^\s\-–—.,()+/!?:;"[\]।]+)|([\s\-–—.,()+/]+)|([!?:;"[\]।]+)/gu;
const DIGIT_CHAR = /^[0-9०-९௦-௯]$/u;

function lowerKeys(entries: Record<string, unknown>): Set<string> {
  return new Set(Object.keys(entries).map((word) => word.toLowerCase()));
}

const unitWords = new Set([...lowerKeys(raw.units.en), ...lowerKeys(raw.units.hi), ...lowerKeys(raw.units.ta)]);
const englishUnits = new Set(Object.entries(raw.units.en).filter(([, v]) => v >= 1).map(([w]) => w.toLowerCase()));
const teenWords = lowerKeys(raw.teens);
const tensWords = lowerKeys(raw.tens);
const multipliers = new Map(Object.entries(raw.multipliers).map(([w, n]) => [w.toLowerCase(), n]));

function pieces(text: string): readonly Piece[] {
  return [...text.matchAll(PIECE)].map((match) => {
    if (match[1] !== undefined) return { kind: "tok", text: match[0] } as const;
    return { kind: match[2] !== undefined ? "sep" : "brk", text: match[0] } as const;
  });
}

function tokenSymbols(token: string): string {
  const lower = token.toLowerCase();
  if (unitWords.has(lower)) return "D";
  if (teenWords.has(lower) || tensWords.has(lower)) return "DD";
  return [...token].map((char) => (DIGIT_CHAR.test(char) ? "D" : "X")).join("");
}

// Symbols for a tens word or multiplier joined to the token two pieces on, or null.
function joined(piece: Piece, gap: Piece | undefined, after: Piece | undefined): string | null {
  if (gap?.kind !== "sep" || after?.kind !== "tok") return null;
  const lower = piece.text.toLowerCase();
  const afterLower = after.text.toLowerCase();
  if (tensWords.has(lower) && englishUnits.has(afterLower)) return "DD";
  const times = multipliers.get(lower);
  if (times !== undefined && (unitWords.has(afterLower) || DIGIT_CHAR.test(after.text))) return "D".repeat(times);
  return null;
}

export function symbolize(text: string): string {
  const list = pieces(text);
  let out = "";
  for (let i = 0; i < list.length; i += 1) {
    const piece = list[i];
    if (piece === undefined) break;
    if (piece.kind === "sep") out += "S";
    else if (piece.kind === "brk") out += "X";
    else {
      const both = joined(piece, list[i + 1], list[i + 2]);
      if (both !== null) i += 2;
      out += both ?? tokenSymbols(piece.text);
    }
  }
  return out;
}

export function oracleMaxRun(text: string): number {
  const runs = symbolize(text).match(/D(?:S*D)*/g) ?? [];
  return Math.max(0, ...runs.map((run) => run.replaceAll("S", "").length));
}
