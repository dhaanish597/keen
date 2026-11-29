// Builds the provider list from the Worker bindings. A provider with no configuration is left
// out, so the router never calls it (requirement 4.6).
import { GROQ_MODEL, WORKERS_AI_MODEL } from "./config.ts";
import { createGroqClient } from "./groq.ts";
import type { ProviderClient } from "./types.ts";
import { createWorkersAiClient } from "./workers-ai.ts";
import type { AiRunner } from "./workers-ai.ts";
export type ProviderEnv = Readonly<{ GROQ_API_KEY?: string | undefined; AI?: Pick<Ai, "run"> | undefined }>;
function runnerOf(ai: Pick<Ai, "run">): AiRunner {
  return { run: (model, input, options) => ai.run(model as never, input as never, options) };
}
export function createProviders(env: ProviderEnv, fetchImpl: typeof fetch): readonly ProviderClient[] {
  const providers: ProviderClient[] = [];
  const key = env.GROQ_API_KEY?.trim() ?? "";
  if (key !== "") providers.push(createGroqClient({ fetch: fetchImpl, apiKey: key, model: GROQ_MODEL }));
  if (env.AI !== undefined) providers.push(createWorkersAiClient({ ai: runnerOf(env.AI), model: WORKERS_AI_MODEL }));
  return providers;
}
