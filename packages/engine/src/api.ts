// Shared contract schemas: `/api/analyze`, the step input, the verdict, events and the
// session state. The browser and the Worker import these, so a change cannot break one
// side silently. No Worker or DOM types here.
import { z } from "zod";
import { EXPLANATION_KEYS } from "./explain.ts";
import { SIGNAL_TYPES, SignalSchema, parseSignals } from "./signals.ts";

// Contract size limits (requirements 2.6, 11.2, 11.3).
export const ANALYZE_LIMITS = { maxWindow: 6, maxText: 500, maxSignals: 32, maxExplanations: 3 } as const;

export const LangSchema = z.enum(["en", "hi", "ta"]);
export const IdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
export const SessionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16}$/);
export const StageSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);
export const RiskSchema = z.int().min(0).max(100);

export const UtteranceSchema = z.object({
  id: IdSchema,
  t: z.number().nonnegative(),
  text: z.string().min(1).max(ANALYZE_LIMITS.maxText),
});

export const WindowSchema = z
  .array(UtteranceSchema)
  .min(1)
  .max(ANALYZE_LIMITS.maxWindow)
  .refine((window) => new Set(window.map((u) => u.id)).size === window.length, {
    message: "utterance ids must be unique",
  });

export const AnalyzeRequestSchema = z
  .object({ sessionId: SessionIdSchema.optional(), lang: LangSchema, window: WindowSchema })
  .strict();

export const ProviderSchema = z.enum(["groq", "workers_ai", "lexicon"]);

const AnalyzeSuccessSchema = z
  .object({
    ok: z.literal(true),
    signals: z.array(SignalSchema).max(ANALYZE_LIMITS.maxSignals),
    provider: ProviderSchema,
    model: z.string().min(1).max(64),
    latencyMs: z.int().nonnegative(),
    degraded: z.boolean(),
  })
  .refine((r) => r.provider !== "lexicon" || r.signals.length === 0, {
    message: "a lexicon response carries no signals",
  });

export const AnalyzeResponseSchema = z.union([
  AnalyzeSuccessSchema,
  z.object({ ok: z.literal(false), error: z.string().min(1).max(200) }),
]);

export const StepInputSchema = z.object({
  now: z.int().nonnegative(),
  lang: LangSchema,
  window: WindowSchema,
  candidates: z
    .array(z.unknown())
    .max(ANALYZE_LIMITS.maxSignals)
    .transform((values) => parseSignals(values).signals),
});

export const EngineEventSchema = z.object({
  type: z.enum(["cut_in", "taar", "keen"]),
  id: z.string().min(1),
  at: z.int().nonnegative(),
  stage: StageSchema,
  risk: RiskSchema,
});

export const VerdictSchema = z.object({
  stage: StageSchema,
  risk: RiskSchema,
  cutIn: z.boolean(),
  keen: z.boolean(),
  explanation: z.array(z.enum(EXPLANATION_KEYS)).min(1).max(ANALYZE_LIMITS.maxExplanations),
  signals: z.array(SignalSchema).max(SIGNAL_TYPES.length),
});

export const FusedSchema = z
  .partialRecord(z.enum(SIGNAL_TYPES), SignalSchema)
  .refine((fused) => Object.entries(fused).every(([type, signal]) => signal.type === type), {
    message: "a fused entry must have the type of its key",
  });

export const SessionStateSchema = z.object({
  version: z.literal(1),
  sessionId: z.string().min(1).max(64),
  stage: StageSchema,
  risk: RiskSchema,
  fused: FusedSchema,
  fired: z.object({ cut_in: z.boolean(), taar: z.boolean(), keen: z.boolean() }),
  updatedAt: z.int().nonnegative().nullable(),
});

export type Lang = z.infer<typeof LangSchema>;
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
export type StepInput = z.output<typeof StepInputSchema>;
export type EngineEvent = z.infer<typeof EngineEventSchema>;
export type Verdict = z.infer<typeof VerdictSchema>;
export type SessionState = z.infer<typeof SessionStateSchema>;
