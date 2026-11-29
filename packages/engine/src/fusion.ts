// Fusion: one signal per type, the greatest under a total order. The result is a lattice
// join, so it is commutative, associative and idempotent, and re-sending a line counts once.
import { SIGNAL_TYPES, type Signal, type SignalType } from "./signals.ts";

export type Fused = Readonly<Partial<Record<SignalType, Signal>>>;

function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1; // `<` compares UTF-16 code units; never localeCompare.
}

function compareConfidence(a: number, b: number): number {
  if (a !== b) return a < b ? -1 : 1;
  if (Object.is(a, b)) return 0;
  return Object.is(a, -0) ? -1 : 1; // -0 sorts below +0 so the order stays total.
}

function sourceRank(signal: Signal): number {
  return signal.source === "lexicon" ? 1 : 0;
}

// The order of requirement 6.2: confidence, then source (lexicon above llm), then
// utterance id, then evidence. Returns -1, 0 or 1.
export function compareSignals(a: Signal, b: Signal): number {
  return (
    compareConfidence(a.confidence, b.confidence) ||
    compareConfidence(sourceRank(a), sourceRank(b)) ||
    compareStrings(a.utteranceId, b.utteranceId) ||
    compareStrings(a.evidence, b.evidence)
  );
}

function greater(a: Signal | undefined, b: Signal | undefined): Signal | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return compareSignals(a, b) >= 0 ? a : b;
}

export function fuse(a: Fused, b: Fused): Fused {
  const out: Partial<Record<SignalType, Signal>> = {};
  for (const type of SIGNAL_TYPES) {
    const winner = greater(a[type], b[type]);
    if (winner !== undefined) out[type] = winner;
  }
  return out;
}

export function fuseAll(signals: readonly Signal[]): Fused {
  return signals.reduce<Fused>((fused, signal) => fuse(fused, { [signal.type]: signal }), {});
}
