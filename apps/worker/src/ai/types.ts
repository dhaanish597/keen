import type { Outcome, PromptMessage } from "./engine-ai.ts";
export type { Outcome, PromptMessage };
export type ProviderId = "groq" | "workers_ai";
export type FailureKind = "timeout" | "rate_limited" | "http_error" | "network" | "bad_shape";
// A provider answered with text, or failed in one of a few known ways. Clients never throw.
export type CompletionResult =
  | Readonly<{ ok: true; text: string }>
  | Readonly<{ ok: false; kind: FailureKind; retryAfterS?: number }>;
export interface ProviderClient {
  readonly id: ProviderId;
  readonly model: string;
  complete(messages: readonly PromptMessage[], signal: AbortSignal): Promise<CompletionResult>;
}
// One request to one provider. A repair retry is a second attempt (requirement 7.2).
export type Attempt = Readonly<{
  provider: ProviderId | "lexicon";
  model: string;
  latencyMs: number;
  ok: boolean;
  degraded: boolean;
  retry: boolean;
  outcome: Outcome;
}>;
// null means success. network joins http_error; bad_shape and a failed parse join schema_error (D15).
export function outcomeOf(kind: FailureKind | "parse_failed" | null): Outcome {
  switch (kind) {
    case null:
      return "ok";
    case "timeout":
      return "timeout";
    case "rate_limited":
      return "rate_limited";
    case "http_error":
    case "network":
      return "http_error";
    case "bad_shape":
    case "parse_failed":
      return "schema_error";
  }
}
