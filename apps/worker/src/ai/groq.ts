// Groq chat completions client. `fetch` is injected, so tests need no network. The API key goes
// only into the Authorization header and never into a log or an error.
import { isAbort, raceSignal } from "./abort.ts";
import { AI_CONFIG, GROQ_URL } from "./config.ts";
import { GroqChatSchema } from "./schemas.ts";
import type { CompletionResult, PromptMessage, ProviderClient } from "./types.ts";
type GroqDeps = Readonly<{ fetch: typeof fetch; apiKey: string; model: string }>;
const SECONDS = /^\d+(\.\d+)?$/;
function retryAfter(res: Response): number | undefined {
  const header = res.headers.get("retry-after")?.trim() ?? "";
  return SECONDS.test(header) ? Number(header) : undefined;
}
async function readAnswer(res: Response, signal: AbortSignal): Promise<CompletionResult> {
  let body: unknown;
  try {
    body = await raceSignal(res.json(), signal);
  } catch (error) {
    if (isAbort(error, signal)) throw error;
    return { ok: false, kind: "bad_shape" };
  }
  const parsed = GroqChatSchema.safeParse(body);
  return parsed.success
    ? { ok: true, text: parsed.data.choices[0]?.message.content ?? "" }
    : { ok: false, kind: "bad_shape" };
}
async function request(deps: GroqDeps, messages: readonly PromptMessage[], signal: AbortSignal): Promise<CompletionResult> {
  const res = await raceSignal(
    deps.fetch(GROQ_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${deps.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: deps.model,
        messages,
        response_format: { type: "json_object" },
        temperature: 0,
        max_completion_tokens: AI_CONFIG.groqMaxCompletionTokens,
        reasoning_effort: AI_CONFIG.reasoningEffort,
      }),
      signal,
    }),
    signal,
  );
  if (res.status === 429) {
    const retryAfterS = retryAfter(res);
    return retryAfterS === undefined ? { ok: false, kind: "rate_limited" } : { ok: false, kind: "rate_limited", retryAfterS };
  }
  if (!res.ok) return { ok: false, kind: "http_error" };
  return readAnswer(res, signal);
}
export function createGroqClient(deps: GroqDeps): ProviderClient {
  return {
    id: "groq",
    model: deps.model,
    async complete(messages, signal) {
      try {
        return await request(deps, messages, signal);
      } catch (error) {
        return { ok: false, kind: isAbort(error, signal) ? "timeout" : "network" };
      }
    },
  };
}
