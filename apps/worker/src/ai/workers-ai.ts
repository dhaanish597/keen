// Workers AI client. The `AI` binding is injected as a minimal runner, so tests need no network.
// The binding may ignore `{ signal }`, so the call is also raced against it.
import { isAbort, raceSignal } from "./abort.ts";
import { AI_CONFIG } from "./config.ts";
import { WorkersAiOutputSchema } from "./schemas.ts";
import type { CompletionResult, ProviderClient } from "./types.ts";
export interface AiRunner {
  run(model: string, input: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<unknown>;
}
// Error 4006: the free daily allocation of neurons is spent (a quota, not a fault).
const QUOTA = /\b4006\b|daily free allocation|rate limit/i;
function failureOf(error: unknown, signal: AbortSignal): CompletionResult {
  if (isAbort(error, signal)) return { ok: false, kind: "timeout" };
  const message = error instanceof Error ? error.message : "";
  return { ok: false, kind: QUOTA.test(message) ? "rate_limited" : "network" };
}
export function createWorkersAiClient(deps: Readonly<{ ai: AiRunner; model: string }>): ProviderClient {
  return {
    id: "workers_ai",
    model: deps.model,
    async complete(messages, signal) {
      try {
        const output = await raceSignal(
          deps.ai.run(
            deps.model,
            {
              messages,
              temperature: 0,
              max_tokens: AI_CONFIG.workersAiMaxTokens,
              response_format: { type: "json_object" },
              reasoning_effort: AI_CONFIG.reasoningEffort,
            },
            { signal },
          ),
          signal,
        );
        const parsed = WorkersAiOutputSchema.safeParse(output);
        return parsed.success
          ? { ok: true, text: parsed.data.choices[0]?.message.content ?? "" }
          : { ok: false, kind: "bad_shape" };
      } catch (error) {
        return failureOf(error, signal);
      }
    },
  };
}
