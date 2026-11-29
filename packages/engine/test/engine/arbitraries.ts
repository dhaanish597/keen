// Shared fast-check generators for the engine property tests. Ties and duplicates are
// generated on purpose: ids, evidence and confidences come from small pools as well as
// from the full range.
import fc from "fast-check";
import { WeightsSchema, type Weights } from "../../src/config/weights-schema.ts";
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

const points = fc.double({ min: 0, max: 100, noNaN: true });
// Weights near the starting values keep sums out of the clamp, where monotonicity bugs show.
const smallPoints = fc.double({ min: 0, max: 25, noNaN: true });
const anyPoints = fc.oneof(points, smallPoints);
const optionalFloor = fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined });

const COMBINATION_TYPES = {
  authority_isolation: ["AUTHORITY_CLAIM", "ISOLATION_DEMAND"],
  isolation_extraction: ["ISOLATION_DEMAND", "PAYMENT_DEMAND"],
} as const;

function combination(id: keyof typeof COMBINATION_TYPES): fc.Arbitrary<unknown> {
  return fc.record({
    id: fc.constant(id),
    types: fc.constant([...COMBINATION_TYPES[id]]),
    bonus: points,
    floor: fc.integer({ min: 0, max: 100 }),
  });
}

const extraCombinations = fc.tuple(
  fc.option(combination("authority_isolation"), { nil: undefined }),
  fc.option(combination("isolation_extraction"), { nil: undefined }),
);

const authorityPayment = fc.record({
  id: fc.constant("authority_payment"),
  types: fc.constant(["AUTHORITY_CLAIM", "PAYMENT_DEMAND"]),
  bonus: points,
  floor: fc.integer({ min: 85, max: 100 }),
});

const floors = fc.record({
  CREDENTIAL_REQUEST: fc.integer({ min: 70, max: 100 }),
  REMOTE_ACCESS: fc.integer({ min: 70, max: 100 }),
  ISOLATION_DEMAND: fc.integer({ min: 50, max: 100 }),
  AUTHORITY_CLAIM: optionalFloor,
  ACCUSATION: optionalFloor,
  URGENCY_THREAT: optionalFloor,
  PAYMENT_DEMAND: optionalFloor,
}, { requiredKeys: ["CREDENTIAL_REQUEST", "REMOTE_ACCESS", "ISOLATION_DEMAND"] });

// Schema-valid weights at and above the hard-rule floors. Checked with WeightsSchema, so a
// generator that drifts from the schema fails loudly instead of testing nothing.
export const weights: fc.Arbitrary<Weights> = fc
  .record({
    version: fc.constant(1),
    base: fc.record(Object.fromEntries(SCAM_TYPES.map((t) => [t, anyPoints]))),
    combinations: fc.tuple(authorityPayment, extraCombinations).map(([ap, [a, b]]) =>
      [ap, a, b].filter((c) => c !== undefined),
    ),
    floors,
    legitDiscount: anyPoints,
    lexiconConfidence: fc.double({ min: 0.01, max: 1, noNaN: true }),
    llmMinConfidence: fc.constant(0.6),
    thresholds: fc.constant({ cutIn: { stage: 3, risk: 50 }, keen: { stage: 5, risk: 70 } }),
    explanationMaxItems: fc.integer({ min: 1, max: 3 }),
  })
  .map((raw) => WeightsSchema.parse(raw));
