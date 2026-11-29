// The closed signal vocabulary. One zod schema defines a signal for the engine, the API and
// model output; anything that does not parse is dropped, never repaired.
import { z } from "zod";

export const SIGNAL_TYPES = [
  "AUTHORITY_CLAIM",
  "ACCUSATION",
  "ISOLATION_DEMAND",
  "URGENCY_THREAT",
  "VERIFICATION_PRETEXT",
  "CREDENTIAL_REQUEST",
  "REMOTE_ACCESS",
  "PAYMENT_DEMAND",
  "PROMISE_OF_GAIN",
  "EMOTIONAL_LEVER",
  "LEGIT_MARKER",
] as const;

export const SCAM_TYPES = [
  "AUTHORITY_CLAIM",
  "ACCUSATION",
  "ISOLATION_DEMAND",
  "URGENCY_THREAT",
  "VERIFICATION_PRETEXT",
  "CREDENTIAL_REQUEST",
  "REMOTE_ACCESS",
  "PAYMENT_DEMAND",
  "PROMISE_OF_GAIN",
  "EMOTIONAL_LEVER",
] as const;

export type SignalType = (typeof SIGNAL_TYPES)[number];
export type ScamType = (typeof SCAM_TYPES)[number];
export type Stage = 0 | 1 | 2 | 3 | 4 | 5;

// Contract size limits (requirement 2.6): named constants, not verdict numbers.
export const SIGNAL_LIMITS = { maxEvidence: 200 } as const;

export const SIGNAL_SOURCES = ["lexicon", "llm"] as const;
export type SignalSource = (typeof SIGNAL_SOURCES)[number];

export const SignalSchema = z
  .object({
    type: z.enum(SIGNAL_TYPES),
    confidence: z.number().min(0).max(1),
    source: z.enum(SIGNAL_SOURCES),
    evidence: z.string().min(1).max(SIGNAL_LIMITS.maxEvidence),
    utteranceId: z.string().min(1),
  })
  .strict();

export type Signal = Readonly<z.infer<typeof SignalSchema>>;

// One utterance of a call window. `text` is redacted before the engine matches it.
export interface Utterance {
  readonly id: string;
  readonly t: number;
  readonly text: string;
}

// Stage that each type raises (engine-rules). LEGIT_MARKER raises none.
export const STAGE_OF: Readonly<Record<SignalType, Stage>> = {
  AUTHORITY_CLAIM: 1,
  EMOTIONAL_LEVER: 1,
  PROMISE_OF_GAIN: 1,
  ACCUSATION: 2,
  VERIFICATION_PRETEXT: 2,
  ISOLATION_DEMAND: 3,
  URGENCY_THREAT: 4,
  CREDENTIAL_REQUEST: 5,
  REMOTE_ACCESS: 5,
  PAYMENT_DEMAND: 5,
  LEGIT_MARKER: 0,
};

export interface ParsedSignals {
  readonly signals: readonly Signal[];
  readonly dropped: number;
}

// Keeps the values that satisfy SignalSchema, in order, and counts the rest. Never throws.
export function parseSignals(values: readonly unknown[]): ParsedSignals {
  const signals: Signal[] = [];
  for (const value of values) {
    const parsed = SignalSchema.safeParse(value);
    if (parsed.success) signals.push(parsed.data);
  }
  return { signals, dropped: values.length - signals.length };
}

// The types that raise stage 5 (Extraction). Same list as the STAGE_OF table.
export const STAGE_FIVE_TYPES = ["CREDENTIAL_REQUEST", "REMOTE_ACCESS", "PAYMENT_DEMAND"] as const;
