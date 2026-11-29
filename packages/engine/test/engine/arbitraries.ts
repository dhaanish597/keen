// Shared fast-check generators for the engine property tests. Ties and duplicates are
// generated on purpose: ids, evidence and confidences come from small pools as well as
// from the full range.
import fc from "fast-check";
import { ANALYZE_LIMITS, LangSchema, type StepInput } from "../../src/api.ts";
import { BUNDLED_RAW } from "../../src/config/bundled.ts";
import { LANGUAGE_LISTS, LexiconFileSchema } from "../../src/config/lexicon-schema.ts";
import { WeightsSchema, type Weights } from "../../src/config/weights-schema.ts";
import { fuseAll, type Fused } from "../../src/fusion.ts";
import { redactWindow } from "../../src/redaction/index.ts";
import {
  SCAM_TYPES,
  SIGNAL_LIMITS,
  SIGNAL_SOURCES,
  SIGNAL_TYPES,
  SignalSchema,
  type Signal,
} from "../../src/signals.ts";
import { email, longRun, noiseWord, shortRun, upi } from "../redaction/arbitraries.ts";
import { FIXTURE_PHRASES } from "./fixtures/lexicon.ts";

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

// ---- Windows, candidates and sessions (T10.1) ----

const CODE_MIXED_WORDS = [
  "hello", "sir", "aap", "kya", "paisa", "ghar", "abhi", "enna", "sollunga", "naan", "bank", "ok",
  "आप", "कृपया", "पैसा", "फोन", "நீங்கள்", "பணம்", "வங்கி", "the", "your", "account", "now", "please",
] as const;

export function phrasesOf(lists: Readonly<Record<string, readonly string[] | undefined>>): readonly string[] {
  return Object.values(lists).flatMap((list) => list ?? []);
}

export const FIXTURE_PHRASE_POOL: readonly string[] = Object.values(FIXTURE_PHRASES).flatMap((lists) => phrasesOf(lists));

// Utterance text that mixes neutral words, lexicon phrases and PII.
export function utteranceTextOf(phrasePool: readonly string[], phraseWeight = 3): fc.Arbitrary<string> {
  const piece = fc.oneof(
    { weight: 4, arbitrary: fc.constantFrom(...CODE_MIXED_WORDS) },
    { weight: 2, arbitrary: noiseWord },
    { weight: phraseWeight, arbitrary: fc.constantFrom(...phrasePool) },
    { weight: 1, arbitrary: fc.oneof(shortRun, longRun, email, upi) },
  );
  return fc.array(piece, { minLength: 1, maxLength: 8 }).map((parts) => parts.join(" "));
}

// Dense text reaches the thresholds quickly; sparse text keeps sessions at lower stages for
// longer, so both the climb and the plateau are exercised.
const DENSE_WEIGHT = 3;
const SPARSE_WEIGHT = 1;
const SPARSE_SHARE = 4;
export const utteranceText: fc.Arbitrary<string> = fc.oneof(
  { weight: 1, arbitrary: utteranceTextOf(FIXTURE_PHRASE_POOL, DENSE_WEIGHT) },
  { weight: SPARSE_SHARE, arbitrary: sparseText() },
);
function sparseText(): fc.Arbitrary<string> {
  return fc
    .array(fc.oneof({ weight: 12, arbitrary: fc.constantFrom(...CODE_MIXED_WORDS) }, { weight: SPARSE_WEIGHT, arbitrary: fc.constantFrom(...FIXTURE_PHRASE_POOL) }), { minLength: 1, maxLength: 6 })
    .map((parts) => parts.join(" "));
}

// 1 to 6 utterances with unique ids u1..un (R11.2).
export function windowOf(text: fc.Arbitrary<string>): fc.Arbitrary<StepInput["window"]> {
  return fc
    .array(text, { minLength: 1, maxLength: ANALYZE_LIMITS.maxWindow })
    .map((texts) =>
      texts.map((t, i) => ({ id: `u${i + 1}`, t: i, text: t.slice(0, ANALYZE_LIMITS.maxText) || "x" })),
    );
}
export const window: fc.Arbitrary<StepInput["window"]> = windowOf(utteranceText);

// Candidates built against a window: grounded slices of its redacted text, mutated evidence,
// unknown ids, source "lexicon", and confidence around the 0.6 bar.
export function candidatesFor(win: StepInput["window"]): fc.Arbitrary<Signal[]> {
  const redacted = redactWindow(win.map((u) => u.text));
  const slice = fc
    .tuple(fc.nat(win.length - 1), fc.nat(), fc.nat(), signalTypeArb)
    .map(([index, a, b, type]) => {
      const text = redacted[index] ?? "";
      const start = a % Math.max(1, text.length);
      const end = Math.min(text.length, start + 1 + (b % 24));
      return { type, evidence: text.slice(start, end), utteranceId: win[index]?.id ?? "u1" };
    });
  const one = fc
    .tuple(
      slice,
      fc.oneof(fc.double({ min: 0.55, max: 0.65, noNaN: true }), confidence),
      fc.constantFrom("llm", "llm", "llm", "lexicon"),
      fc.constantFrom("keep", "keep", "mutate", "unknown-id", "empty"),
    )
    .map(([s, conf, source, mode]): unknown => ({
      type: s.type,
      confidence: conf,
      source,
      evidence: mode === "mutate" ? `${s.evidence}~` : mode === "empty" ? "" : s.evidence,
      utteranceId: mode === "unknown-id" ? "zz-unknown" : s.utteranceId,
    }));
  return fc
    .array(one, { maxLength: 8 })
    .map((values) => values.flatMap((v) => (SignalSchema.safeParse(v).success ? [SignalSchema.parse(v)] : [])));
}
const signalTypeArb = fc.constantFrom(...SIGNAL_TYPES);

export const stepInputOf = (text: fc.Arbitrary<string>): fc.Arbitrary<Omit<StepInput, "now">> =>
  windowOf(text).chain((win) =>
    fc.record({ lang: fc.constantFrom(...LangSchema.options), window: fc.constant(win), candidates: candidatesFor(win) }),
  );

// A session: 1 to `maxSteps` inputs with strictly increasing `now`.
export function sessionOf(text: fc.Arbitrary<string>, maxSteps = 30): fc.Arbitrary<StepInput[]> {
  return fc
    .array(stepInputOf(text), { minLength: 1, maxLength: maxSteps })
    .map((inputs) => inputs.map((input, i) => ({ ...input, now: (i + 1) * 1000 })));
}
const SHORT_SESSION = 3;
export const session: fc.Arbitrary<StepInput[]> = fc.oneof(
  sessionOf(utteranceText),
  sessionOf(sparseText(), SHORT_SESSION),
);

// Windows that the Matcher reads as neutral or LEGIT_MARKER only (R8.8's domain).
export function legitTextOf(legitPhrases: readonly string[]): fc.Arbitrary<string> {
  return fc
    .array(
      fc.oneof(
        { weight: 3, arbitrary: fc.constantFrom(...legitPhrases) },
        { weight: 4, arbitrary: fc.constantFrom(...CODE_MIXED_WORDS) },
      ),
      { minLength: 1, maxLength: 6 },
    )
    .map((parts) => parts.join(" "));
}

export const LEGIT_FIXTURE_PHRASES: readonly string[] = phrasesOf(FIXTURE_PHRASES.LEGIT_MARKER);

export const legitCandidates = (win: StepInput["window"]): fc.Arbitrary<Signal[]> =>
  fc.array(
    fc.tuple(fc.nat(win.length - 1), confidence, fc.constantFrom("llm", "lexicon")).map(
      ([index, conf, source]): Signal => ({
        type: "LEGIT_MARKER",
        confidence: conf,
        source: source as "llm" | "lexicon",
        evidence: (win[index]?.text ?? "x").slice(0, 10) || "x",
        utteranceId: win[index]?.id ?? "u1",
      }),
    ),
    { maxLength: 4 },
  );


// ---- The bundled lexicon (T12.2) ----
// Phrase pools read from the bundled files, so the same properties run against real content.
function bundledPhrases(type: (typeof SIGNAL_TYPES)[number]): readonly string[] {
  const file = LexiconFileSchema.parse(BUNDLED_RAW.lexicon[type]);
  return LANGUAGE_LISTS.flatMap((list) => file.phrases[list]);
}
export const BUNDLED_PHRASE_POOL: readonly string[] = SIGNAL_TYPES.flatMap((type) => bundledPhrases(type));
export const BUNDLED_LEGIT_PHRASES: readonly string[] = bundledPhrases("LEGIT_MARKER");
export const bundledSession: fc.Arbitrary<StepInput[]> = fc.oneof(
  sessionOf(utteranceTextOf(BUNDLED_PHRASE_POOL, DENSE_WEIGHT)),
  sessionOf(
    fc
      .array(fc.oneof({ weight: 12, arbitrary: fc.constantFrom(...CODE_MIXED_WORDS) }, { weight: SPARSE_WEIGHT, arbitrary: fc.constantFrom(...BUNDLED_PHRASE_POOL) }), { minLength: 1, maxLength: 6 })
      .map((parts) => parts.join(" ")),
    SHORT_SESSION,
  ),
);
