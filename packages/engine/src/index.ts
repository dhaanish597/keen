// Public surface of @keen/engine. The same code runs in the browser, the Worker, keen-mcp,
// the evaluation scripts and the tests, so everything exported here stays pure.
export const ENGINE_VERSION = "0.0.0";

export { EngineConfigError } from "./errors.ts";

export {
  SCAM_TYPES,
  SIGNAL_LIMITS,
  SIGNAL_SOURCES,
  SIGNAL_TYPES,
  STAGE_FIVE_TYPES,
  STAGE_OF,
  SignalSchema,
  parseSignals,
} from "./signals.ts";
export type {
  ParsedSignals,
  ScamType,
  Signal,
  SignalSource,
  SignalType,
  Stage,
  Utterance,
} from "./signals.ts";

export { ENGINE_CONFIG, compileConfig } from "./config/load.ts";
export type {
  CompileOptions,
  CompiledLexicon,
  CompiledPhrase,
  EngineConfig,
  RawConfig,
} from "./config/load.ts";
export { COMBINATION_IDS, WeightsSchema } from "./config/weights-schema.ts";
export type { CombinationId, Weights } from "./config/weights-schema.ts";
export {
  LANGUAGE_LISTS,
  LexiconFileSchema,
  PHRASE_LIMITS,
  VariantsSchema,
} from "./config/lexicon-schema.ts";
export type { LanguageList, LexiconFile, Variants } from "./config/lexicon-schema.ts";

export { normalizeToken, tokenize } from "./normalize.ts";
export type { Token } from "./normalize.ts";
export { matchUtterance, matchWindow } from "./matcher.ts";
export { confirmSignals, groundSignals } from "./grounding.ts";
export { compareSignals, fuse, fuseAll } from "./fusion.ts";
export type { Fused } from "./fusion.ts";
export { computeRisk, legitDiscountApplies } from "./risk.ts";
export { candidateStage, nextStage } from "./stage.ts";
export { EXPLANATION_KEYS, explain } from "./explain.ts";
export type { ExplanationKey } from "./explain.ts";

export {
  ANALYZE_LIMITS,
  AnalyzeRequestSchema,
  AnalyzeResponseSchema,
  EngineEventSchema,
  FusedSchema,
  IdSchema,
  LangSchema,
  ProviderSchema,
  RiskSchema,
  SessionIdSchema,
  SessionStateSchema,
  StageSchema,
  StepInputSchema,
  UtteranceSchema,
  VerdictSchema,
  WindowSchema,
} from "./api.ts";
export type {
  AnalyzeRequest,
  AnalyzeResponse,
  EngineEvent,
  Lang,
  SessionState,
  StepInput,
  Verdict,
} from "./api.ts";

// Redaction (redaction-privacy spec).
export { redact, redactWindow, escapeTranscript } from "./redaction/index.ts";
// Step reducer (scam-engine T10).
export { initialState, step } from "./step.ts";
export type { StepResult } from "./step.ts";

// AI signal layer (ai-signal-layer spec).
export * from "./ai/index.ts";
// Replay and Graveyard (replay-graveyard spec).
export * from "./graveyard/index.ts";
