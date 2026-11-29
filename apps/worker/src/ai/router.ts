// Provider router: Groq, then Workers AI, then lexicon-only. Each provider gets one abort signal
// shared by its first attempt and its repair retry. Every path returns a valid response: the
// model proposes signals, the Worker keeps only grounded closed-enum ones, and the rule engine in
// the browser decides what they mean.
import { groundSignals } from "@keen/engine";
import type { AnalyzeRequest, AnalyzeResponse, Signal } from "@keen/engine";
import { isAbort, raceSignal } from "./abort.ts";
import { buildRepairMessages, buildSignalPrompt, parseModelOutput } from "./engine-ai.ts";
import type { Cooldown } from "./cooldown.ts";
import { outcomeOf } from "./types.ts";
import type { Attempt, CompletionResult, FailureKind, PromptMessage, ProviderClient } from "./types.ts";
export interface CallBudget {
  tryConsume(): Promise<boolean>;
}
export type RouterDeps = Readonly<{
  providers: readonly ProviderClient[];
  budget: CallBudget;
  cooldown: Cooldown;
  now: () => number;
  timeoutMs: number;
  systemPrompt: string;
}>;
export type RouteResult = Readonly<{ response: AnalyzeResponse; attempts: readonly Attempt[] }>;
type Failure = FailureKind | "parse_failed";
type Tried =
  | Readonly<{ kind: "stopped" }>
  | Readonly<{ kind: "answered"; signals: readonly Signal[] }>
  | Readonly<{ kind: "failed"; failure: Failure; retryAfterS?: number; text?: string; issues?: string }>;
type Run = Readonly<{ deps: RouterDeps; req: AnalyzeRequest; attempts: Attempt[] }>;
async function complete(
  provider: ProviderClient,
  messages: readonly PromptMessage[],
  signal: AbortSignal,
): Promise<CompletionResult> {
  try {
    return await raceSignal(provider.complete(messages, signal), signal);
  } catch (error) {
    return { ok: false, kind: isAbort(error, signal) ? "timeout" : "network" };
  }
}
function record(run: Run, provider: ProviderClient, startedAt: number, retry: boolean, failure: Failure | null): void {
  run.attempts.push({
    provider: provider.id,
    model: provider.model,
    latencyMs: Math.max(0, Math.round(run.deps.now() - startedAt)),
    ok: failure === null,
    degraded: false,
    retry,
    outcome: outcomeOf(failure),
  });
}
async function tryOnce(
  run: Run,
  provider: ProviderClient,
  messages: readonly PromptMessage[],
  signal: AbortSignal,
  retry: boolean,
): Promise<Tried> {
  if (!(await run.deps.budget.tryConsume())) return { kind: "stopped" };
  const startedAt = run.deps.now();
  const result = await complete(provider, messages, signal);
  if (!result.ok) {
    record(run, provider, startedAt, retry, result.kind);
    return result.retryAfterS === undefined
      ? { kind: "failed", failure: result.kind }
      : { kind: "failed", failure: result.kind, retryAfterS: result.retryAfterS };
  }
  const parsed = parseModelOutput(result.text);
  if (!parsed.ok) {
    record(run, provider, startedAt, retry, "parse_failed");
    return { kind: "failed", failure: "parse_failed", text: result.text, issues: parsed.issues };
  }
  record(run, provider, startedAt, retry, null);
  return { kind: "answered", signals: groundSignals(parsed.signals, run.req.window) };
}
type Verdict = Readonly<{ done: Tried }> | "next";
function coolIfLimited(run: Run, provider: ProviderClient, tried: Tried): void {
  if (tried.kind === "failed" && tried.failure === "rate_limited") {
    run.deps.cooldown.coolFor(provider.id, run.deps.now(), tried.retryAfterS);
  }
}
async function runProvider(run: Run, provider: ProviderClient, prior: readonly PromptMessage[]): Promise<Verdict> {
  const signal = AbortSignal.timeout(run.deps.timeoutMs);
  const first = await tryOnce(run, provider, prior, signal, false);
  coolIfLimited(run, provider, first);
  if (first.kind !== "failed") return { done: first };
  if (first.failure !== "parse_failed" || signal.aborted) return "next";
  const repair = buildRepairMessages(prior, first.text ?? "", first.issues ?? "");
  const second = await tryOnce(run, provider, repair, signal, true);
  coolIfLimited(run, provider, second);
  return second.kind === "failed" ? "next" : { done: second };
}
function lexiconResult(run: Run, startedAt: number): RouteResult {
  const latencyMs = Math.max(0, Math.round(run.deps.now() - startedAt));
  const outcome = run.attempts.at(-1)?.outcome ?? "rate_limited";
  const row: Attempt = { provider: "lexicon", model: "none", latencyMs, ok: false, degraded: true, retry: false, outcome };
  const response: AnalyzeResponse = { ok: true, signals: [], provider: "lexicon", model: "none", latencyMs, degraded: true };
  return { response, attempts: [...run.attempts, row] };
}
export async function routeAnalyze(deps: RouterDeps, req: AnalyzeRequest): Promise<RouteResult> {
  const startedAt = deps.now();
  const run: Run = { deps, req, attempts: [] };
  const prior = buildSignalPrompt({ systemPrompt: deps.systemPrompt, window: req.window, lang: req.lang });
  for (const provider of deps.providers) {
    if (deps.cooldown.isCooling(provider.id, deps.now())) continue;
    const verdict = await runProvider(run, provider, prior);
    if (verdict === "next") continue;
    if (verdict.done.kind === "answered") {
      const latencyMs = Math.max(0, Math.round(deps.now() - startedAt));
      const response: AnalyzeResponse = {
        ok: true,
        signals: [...verdict.done.signals],
        provider: provider.id,
        model: provider.model,
        latencyMs,
        degraded: false,
      };
      return { response, attempts: run.attempts };
    }
    break;
  }
  return lexiconResult(run, startedAt);
}
