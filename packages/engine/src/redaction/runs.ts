// Digit runs: grouping units, the Luhn check and the [NUM] / [CARD] decision.
import type { RedactionConfig } from "./config.ts";
import { isSeparator, type DigitUnit } from "./units.ts";

export interface DigitRun {
  readonly start: number;
  readonly end: number;
  readonly units: readonly DigitUnit[];
  readonly digits: string; // concatenation of unit digits; its length is the run length
}

export type RunToken = "[NUM]" | "[CARD]";

function onlySeparators(text: string, from: number, to: number): boolean {
  for (let i = from; i < to; i += 1) if (!isSeparator(text.charAt(i))) return false;
  return true;
}

function toRun(units: readonly DigitUnit[]): DigitRun {
  const first = units[0];
  const last = units[units.length - 1];
  if (first === undefined || last === undefined) throw new Error("empty digit run");
  return { start: first.start, end: last.end, units, digits: units.map((unit) => unit.digits).join("") };
}

// Consecutive units join one run when only separator characters lie between them.
export function groupRuns(text: string, units: readonly DigitUnit[]): readonly DigitRun[] {
  const runs: DigitRun[] = [];
  let current: DigitUnit[] = [];
  for (const unit of units) {
    const previous = current[current.length - 1];
    if (previous !== undefined && !onlySeparators(text, previous.end, unit.start)) {
      runs.push(toRun(current));
      current = [];
    }
    current.push(unit);
  }
  if (current.length > 0) runs.push(toRun(current));
  return runs;
}

export function luhnValid(digits: string): boolean {
  if (digits.length === 0) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let value = digits.charCodeAt(i) - 48;
    if (value < 0 || value > 9) return false;
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0;
}

export function classifyRun(run: DigitRun, config: RedactionConfig): RunToken | null {
  const length = run.digits.length;
  if (length < config.minDigitRun) return null;
  const isCard = length >= config.card.minDigits && length <= config.card.maxDigits;
  return isCard && luhnValid(run.digits) ? "[CARD]" : "[NUM]";
}
