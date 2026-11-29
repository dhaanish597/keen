// What the station's runtime reports to the "what the engine saw" panel (replay-graveyard 6.1, 6.2).
// The objects are the ones `step` and the analyze client returned; nothing is computed a second time.
import type { Signal, Verdict } from "@keen/engine";
import type { AnalyzeOutcome } from "../station/analyze/scheduler.ts";

export type AnalyzeProvider = "groq" | "workers_ai" | "lexicon";

export type StepTrace = Readonly<{
  kind: "step";
  at: number;
  /** The utterance ids in the window the engine judged. */
  ids: readonly string[];
  /** `local`: the lexicon alone, as soon as a final arrived. `candidates`: with a model answer. */
  source: "local" | "candidates";
  accepted: readonly Signal[];
  verdict: Verdict;
}>;

export type AnalyzeTrace = Readonly<{
  kind: "analyze";
  at: number;
  ids: readonly string[];
  result: AnalyzeOutcome;
  provider: AnalyzeProvider | null;
  model: string | null;
  latencyMs: number | null;
  degraded: boolean | null;
}>;

export type EngineTrace = StepTrace | AnalyzeTrace;

/** A Replay run is short and shares the model quota with everyone, so it asks the model at most 8 times. */
export const REPLAY_STATION_LIMITS = { maxAnalyze: 8 } as const;

/** The panel keeps this many rows in memory. */
export const MAX_TRACES = 60;

/** Appends a trace and drops the oldest beyond `MAX_TRACES`. */
export const appendTrace = (traces: readonly EngineTrace[], next: EngineTrace): readonly EngineTrace[] =>
  [...traces, next].slice(-MAX_TRACES);
