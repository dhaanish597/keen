// The part of POST /api/analyze after the request is accepted: limits, the model-call budget, the
// provider router, response validation and telemetry. Logs hold route, provider, model, outcome
// and latency only. Never window text, evidence, model output, addresses, tokens or keys.
import { AnalyzeResponseSchema } from "@keen/engine";
import type { AnalyzeRequest, AnalyzeResponse } from "@keen/engine";
import { analyzeChecks, modelCallChecks, sessionKey } from "../limits/policy.ts";
import { log } from "../log.ts";
import type { CounterStore } from "../limits/counter-store.ts";
import { toTelemetryRows, writeTelemetry } from "../telemetry/index.ts";
import type { AppDeps } from "./app-deps.ts";
import { MESSAGES } from "./messages.ts";
import { createProviders } from "./providers.ts";
import { routeAnalyze } from "./router.ts";
import type { CallBudget } from "./router.ts";
import type { Attempt } from "./types.ts";
export type AnalyzeCall = Readonly<{
  deps: AppDeps;
  env: Env;
  request: AnalyzeRequest;
  sessionId: string;
  client: string;
  now: number;
  waitUntil: (work: Promise<unknown>) => void;
}>;
export type AnalyzeOutcome =
  | Readonly<{ status: 200; body: AnalyzeResponse }>
  | Readonly<{ status: 429; body: { ok: false; error: string } }>;
function lexiconResponse(latencyMs: number): AnalyzeResponse {
  return { ok: true, signals: [], provider: "lexicon", model: "none", latencyMs, degraded: true };
}
// Requirement 5.1: whatever came out, only a schema-valid body is sent.
export function validResponseOrLexicon(response: AnalyzeResponse, latencyMs: number): AnalyzeResponse {
  const parsed = AnalyzeResponseSchema.safeParse(response);
  if (parsed.success) return parsed.data;
  log({ event: "response_invalid", route: "analyze" });
  return lexiconResponse(latencyMs);
}
function sessionBudget(store: CounterStore, subject: string, now: number): CallBudget {
  return {
    async tryConsume() {
      try {
        return (await store.tryConsume(modelCallChecks(subject, now))).every((ok) => ok);
      } catch {
        log({ event: "limits_unavailable", route: "analyze", kind: "model_calls" });
        return false;
      }
    },
  };
}
function record(call: AnalyzeCall, attempts: readonly Attempt[]): void {
  for (const a of attempts) {
    if (!a.ok) log({ event: "analyze_attempt", route: "analyze", provider: a.provider, model: a.model, outcome: a.outcome, latencyMs: a.latencyMs });
  }
  call.waitUntil(writeTelemetry(call.env.DB, toTelemetryRows(attempts, call.now)));
}
async function admitted(call: AnalyzeCall, store: CounterStore, subject: string): Promise<boolean | "unavailable"> {
  try {
    return (await store.tryConsume(analyzeChecks(subject, call.client, call.now)))[0] === true;
  } catch {
    log({ event: "limits_unavailable", route: "analyze", kind: "rate" });
    return "unavailable";
  }
}
export async function runAnalyze(call: AnalyzeCall): Promise<AnalyzeOutcome> {
  const store = call.deps.counterStore(call.env);
  const subject = await sessionKey(call.sessionId); // D1 counters carry a hash, never the session ID (privacy L4)
  const gate = await admitted(call, store, subject);
  if (gate === false) return { status: 429, body: { ok: false, error: MESSAGES.busy } };
  if (gate === "unavailable") {
    record(call, [{ provider: "lexicon", model: "none", latencyMs: 0, ok: false, degraded: true, retry: false, outcome: "http_error" }]);
    return { status: 200, body: lexiconResponse(0) };
  }
  const result = await routeAnalyze(
    {
      providers: createProviders(call.env, call.deps.fetch),
      budget: sessionBudget(store, subject, call.now),
      cooldown: call.deps.cooldown,
      now: call.deps.now,
      timeoutMs: call.deps.providerTimeoutMs,
      systemPrompt: call.deps.systemPrompt,
    },
    call.request,
  );
  record(call, result.attempts);
  const latencyMs = result.response.ok ? result.response.latencyMs : 0;
  return { status: 200, body: validResponseOrLexicon(result.response, latencyMs) };
}
