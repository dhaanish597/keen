// Digit units: digit characters and digit words with their offsets in the text.
import type { RedactionConfig } from "./config.ts";

export interface DigitUnit {
  readonly start: number; // offset of the first character of the unit
  readonly end: number; // offset after the last character
  readonly digits: string; // the ASCII digits it denotes, e.g. "98" for "ninety eight"
}

interface Token {
  readonly start: number;
  readonly end: number;
  readonly lower: string;
}

interface Lookup {
  readonly units: ReadonlyMap<string, number>;
  readonly englishUnits: ReadonlyMap<string, number>; // one..nine, used after a tens word
  readonly teens: ReadonlyMap<string, string>;
  readonly tens: ReadonlyMap<string, number>;
  readonly multipliers: ReadonlyMap<string, number>;
}

const SEPARATOR = /[\s\-–—.,()+/]/u;
const OTHER_BOUNDARY = /[!?:;"[\]।]/u;
const NATIVE_ZERO: ReadonlyArray<readonly [number, number]> = [
  [0x30, 0x39], // ASCII
  [0x966, 0x96f], // Devanagari
  [0xbe6, 0xbef], // Tamil
];

export function isSeparator(char: string): boolean {
  return SEPARATOR.test(char);
}

function isBoundary(char: string): boolean {
  return SEPARATOR.test(char) || OTHER_BOUNDARY.test(char);
}

// The ASCII digit a digit character denotes, or null.
export function digitValue(code: number): number | null {
  for (const [low, high] of NATIVE_ZERO) {
    if (code >= low && code <= high) return code - low;
  }
  return null;
}

const lookups = new WeakMap<RedactionConfig, Lookup>();

function lowered(entries: Readonly<Record<string, number>>): Map<string, number> {
  return new Map(Object.entries(entries).map(([word, value]) => [word.toLowerCase(), value]));
}

function buildLookup(config: RedactionConfig): Lookup {
  const english = lowered(config.units.en);
  return {
    units: new Map([...lowered(config.units.en), ...lowered(config.units.hi), ...lowered(config.units.ta)]),
    englishUnits: new Map([...english].filter(([, value]) => value >= 1)),
    teens: new Map(Object.entries(config.teens).map(([word, value]) => [word.toLowerCase(), value])),
    tens: lowered(config.tens),
    multipliers: lowered(config.multipliers),
  };
}

function lookupFor(config: RedactionConfig): Lookup {
  const cached = lookups.get(config);
  if (cached !== undefined) return cached;
  const built = buildLookup(config);
  lookups.set(config, built);
  return built;
}

function tokenize(text: string): readonly Token[] {
  const tokens: Token[] = [];
  let start = -1;
  for (let i = 0; i <= text.length; i += 1) {
    const atEnd = i === text.length;
    if (atEnd || isBoundary(text.charAt(i))) {
      if (start >= 0) tokens.push({ start, end: i, lower: text.slice(start, i).toLowerCase() });
      start = -1;
    } else if (start < 0) {
      start = i;
    }
  }
  return tokens;
}

function onlySeparators(text: string, from: number, to: number): boolean {
  for (let i = from; i < to; i += 1) if (!isSeparator(text.charAt(i))) return false;
  return true;
}

function singleDigitChar(text: string, token: Token): number | null {
  return token.end - token.start === 1 ? digitValue(text.charCodeAt(token.start)) : null;
}

// A tens word followed by a unit word (one..nine) is one unit of two digits.
function readCompound(text: string, tokens: readonly Token[], at: number, lookup: Lookup): DigitUnit | null {
  const token = tokens[at];
  const next = tokens[at + 1];
  const tens = token === undefined ? undefined : lookup.tens.get(token.lower);
  if (token === undefined || next === undefined || tens === undefined) return null;
  const unit = lookup.englishUnits.get(next.lower);
  if (unit === undefined || !onlySeparators(text, token.end, next.start)) return null;
  return { start: token.start, end: next.end, digits: `${tens}${unit}` };
}

// "double" or "triple" before one digit word or one digit character repeats that digit.
function readMultiplier(text: string, tokens: readonly Token[], at: number, lookup: Lookup): DigitUnit | null {
  const token = tokens[at];
  const next = tokens[at + 1];
  const times = token === undefined ? undefined : lookup.multipliers.get(token.lower);
  if (token === undefined || next === undefined || times === undefined) return null;
  if (!onlySeparators(text, token.end, next.start)) return null;
  const digit = lookup.units.get(next.lower) ?? singleDigitChar(text, next);
  if (digit === null || digit === undefined) return null;
  return { start: token.start, end: next.end, digits: String(digit).repeat(times) };
}

function readWord(token: Token, lookup: Lookup): DigitUnit | null {
  const unit = lookup.units.get(token.lower);
  const teen = lookup.teens.get(token.lower);
  const tens = lookup.tens.get(token.lower);
  const digits = unit !== undefined ? String(unit) : (teen ?? (tens === undefined ? undefined : `${tens}0`));
  return digits === undefined ? null : { start: token.start, end: token.end, digits };
}

function readDigitChars(text: string, token: Token): readonly DigitUnit[] {
  const found: DigitUnit[] = [];
  for (let i = token.start; i < token.end; i += 1) {
    const value = digitValue(text.charCodeAt(i));
    if (value !== null) found.push({ start: i, end: i + 1, digits: String(value) });
  }
  return found;
}

export function scanUnits(text: string, config: RedactionConfig): readonly DigitUnit[] {
  const lookup = lookupFor(config);
  const tokens = tokenize(text);
  const units: DigitUnit[] = [];
  let at = 0;
  while (at < tokens.length) {
    const token = tokens[at];
    if (token === undefined) break;
    const joined = readCompound(text, tokens, at, lookup) ?? readMultiplier(text, tokens, at, lookup);
    if (joined !== null) {
      units.push(joined);
      at += 2;
      continue;
    }
    const word = readWord(token, lookup);
    if (word !== null) units.push(word);
    else units.push(...readDigitChars(text, token));
    at += 1;
  }
  return units;
}
