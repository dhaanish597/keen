// How many train turns a phrase would match, split by scam and benign scripts. Train only:
// measuring on dev would tune the lexicon on dev (D41). Pure.
import { redact, tokenize } from "@keen/engine";
import type { Variants } from "@keen/engine";
import type { Script } from "../../../scripts/lib/corpus-schema.mjs";
export interface ImpactGroup {
  readonly turns: number;
  readonly scripts: readonly string[];
}
export interface TrainImpact {
  readonly turns: number;
  readonly scam: ImpactGroup;
  readonly benign: ImpactGroup;
}
function containsRun(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0) return false;
  for (let at = 0; at + needle.length <= haystack.length; at += 1) {
    if (needle.every((token, k) => haystack[at + k] === token)) return true;
  }
  return false;
}
function matchingTurns(script: Script, tokens: readonly string[], variants: Variants): number {
  return script.turns.filter((turn) => {
    const norms = tokenize(redact(turn.text), variants).map((t) => t.norm);
    return containsRun(norms, tokens);
  }).length;
}
function group(rows: readonly (readonly [string, number])[]): ImpactGroup {
  const hit = rows.filter(([, turns]) => turns > 0);
  return { turns: hit.reduce((sum, [, turns]) => sum + turns, 0), scripts: hit.map(([id]) => id) };
}
export function trainImpact(tokens: readonly string[], scripts: readonly Script[], variants: Variants): TrainImpact {
  const rows = scripts.map((s) => [s, matchingTurns(s, tokens, variants)] as const);
  const of = (label: Script["label"]): ImpactGroup =>
    group(rows.filter(([s]) => s.label === label).map(([s, turns]) => [s.id, turns] as const));
  const scam = of("scam");
  const benign = of("benign");
  return { turns: scam.turns + benign.turns, scam, benign };
}
