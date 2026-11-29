// Shared fast-check generators for the engine property tests. Ties and duplicates are
// generated on purpose: ids, evidence and confidences come from small pools as well as
// from the full range.
import fc from "fast-check";
import { fuseAll, type Fused } from "../../src/fusion.ts";
import {
  SCAM_TYPES,
  SIGNAL_LIMITS,
  SIGNAL_SOURCES,
  SIGNAL_TYPES,
  type Signal,
} from "../../src/signals.ts";

const ID_POOL = ["u1", "u2", "u3", "a", "b", "\u{1F600}", "\uFF5E", "Z", "z"] as const;
const EVIDENCE_POOL = ["otp", "safe account", "do not tell anyone", "a", "b", "\u0915\u094D\u0937", "Z", "z"] as const;
const CONFIDENCE_POOL = [-0, 0, 0.1, 0.5, 0.59, 0.6, 0.8, 1] as const;

export const confidence: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(...CONFIDENCE_POOL),
  fc.double({ min: 0, max: 1, noNaN: true }),
);

const utteranceId: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom(...ID_POOL),
  fc.stringMatching(/^[A-Za-z0-9_-]{1,32}$/),
);

const evidence: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom(...EVIDENCE_POOL),
  fc.string({ unit: "grapheme", minLength: 1, maxLength: SIGNAL_LIMITS.maxEvidence }),
);

function signalOf(types: readonly (typeof SIGNAL_TYPES)[number][]): fc.Arbitrary<Signal> {
  return fc.record({
    type: fc.constantFrom(...types),
    confidence,
    source: fc.constantFrom(...SIGNAL_SOURCES),
    evidence,
    utteranceId,
  });
}

export const signal: fc.Arbitrary<Signal> = signalOf(SIGNAL_TYPES);
export const scamSignal: fc.Arbitrary<Signal> = signalOf(SCAM_TYPES);

// 0 to 20 signals; duplicates and ties are likely.
export const signalList: fc.Arbitrary<Signal[]> = fc.array(signal, { maxLength: 20 });

export const fusedSet: fc.Arbitrary<Fused> = signalList.map((signals) => fuseAll(signals));
