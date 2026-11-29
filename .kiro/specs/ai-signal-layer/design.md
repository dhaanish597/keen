# Design: AI signal layer

## Overview

This spec is **Design-First**: this document was written first and `requirements.md` is derived
from it. It covers the path from a redacted window of utterances to typed, grounded signals:
the versioned extractor prompt, a pure prompt builder, `POST /api/analyze` with its provider
router (Groq, then Workers AI, then lexicon-only), rate limits and the model-call cap, D1
telemetry, `GET /api/health` and `GET /api/lab`.

The model never decides anything. It returns signals from the closed `SignalType` enum, each
with evidence. The Worker drops unknown types, grounds the rest with the engine's
`groundSignals(signals, window)`, and returns them. The browser's rule engine (`step`) sets
stage and risk.

Engine names used here and owned by the scam-engine and redaction-privacy specs: `redact`,
`redactWindow`, `escapeTranscript`, `SignalSchema`, `SignalType`, `groundSignals`, `AnalyzeRequestSchema`,
`AnalyzeResponseSchema` (`packages/engine/src/api.ts`). This spec does not redefine them.
`verifyToken` and `TokenClaims` come from guardian-switchboard (`apps/worker/src/auth/tokens.ts`).

### Spike results (29 Nov 2026)

| Finding | Value |
|---|---|
| Groq model ID | `openai/gpt-oss-20b` with `response_format: { type: "json_object" }` |
| Groq latency | 685 to 1,163 ms on en, Hinglish and Tanglish windows |
| Groq output | Valid JSON, evidence grounded in the window |
| Injection | An injected "ignore your instructions" line was ignored |
| Groq free tier (response headers) | 1,000 requests/day, 8,000 tokens/minute |
| Workers AI candidates | `@cf/openai/gpt-oss-20b` (default in `ai/config.ts`: same prompt as Groq), `@cf/zai-org/glm-4.7-flash` (only if the live check fails) |

Not yet confirmed: the Workers AI model (task 1.2), whether Groq accepts `reasoning_effort` for
this model, and real prompt token counts (task 1.3).

**Blunt risk.** 8,000 tokens/minute, not 1,000 requests/day, is the binding Groq limit. A call
with a ~1,000-token system prompt, a 6-utterance window and reasoning output is an estimated
1,500 tokens, so Groq serves roughly five calls a minute across all users. Under live load most
calls will fall through to Workers AI. Task 1.3 measures `usage` and sets a prompt budget.

## Architecture

```
station (browser)                 Worker (apps/worker/src)                     providers
 redact → POST /api/analyze ──▶  routes/analyze.ts
   Bearer station token            │ verifyToken (role station, not expired) else 401
                                   │ zod parse (≤ 6 utterances), redactWindow() again
                                   │ limits/ (D1 rate_limits): 30/min session, 600/day IP
                                   ▼
                                 ai/router.ts ── budget.tryConsume (40/session) ──▶ ai/groq.ts ──▶ Groq
                                   │   2.5 s per provider, 1 repair retry          ai/workers-ai.ts ─▶ env.AI
                                   │   parseModelOutput → groundSignals
                                   ▼
                                 AnalyzeResponseSchema.parse ──▶ JSON
                                 waitUntil(telemetry.ts → D1 telemetry)
```

| File | Role |
|---|---|
| `packages/engine/prompts/signal-extractor.v1.md` | Versioned prompt (source of truth) |
| `packages/engine/src/prompt.ts` | Pure builder: messages from prompt text + window |
| `packages/engine/src/model-output.ts` | Pure parser: raw model text → valid signals or issues |
| `packages/engine/src/ops-api.ts` | `HealthResponseSchema`, `LabResponseSchema` (shared with web) |
| `scripts/build-prompts.mjs` | Writes the prompt into `apps/worker/src/ai/prompts.generated.ts` |
| `apps/worker/src/ai/config.ts` | Model IDs, timeouts, window size, caps (constants) |
| `apps/worker/src/ai/types.ts` | `ProviderClient`, `CompletionResult`, `Attempt` |
| `apps/worker/src/ai/groq.ts`, `ai/workers-ai.ts` | Provider clients with injected `fetch` / `AI` |
| `apps/worker/src/ai/router.ts` | Provider order, timeouts, repair, fallback |
| `apps/worker/src/ai/cooldown.ts` | Per-isolate skip after a Groq 429 |
| `apps/worker/src/limits/*.ts` | Policy, client key, `CounterStore` (D1 and in-memory) |
| `apps/worker/src/telemetry.ts` | Row type and batched insert |
| `apps/worker/src/lab/summary.ts` | Pure aggregation for `/api/lab` |
| `apps/worker/src/routes/{analyze,health,lab}.ts` | Hono sub-apps mounted by `app.ts` |
| `apps/worker/migrations/0001_telemetry.sql`, `0002_rate_limits.sql` | D1 schema |

`app.ts` keeps no `cloudflare:*` imports. `index.ts` adds a `scheduled` handler that deletes
expired `rate_limits` rows once a day (a free-plan cron trigger in `wrangler.jsonc`).

### Why the prompt is generated into the Worker
The engine stays free of corpus sentences (structure rule 3), but the few-shot examples are
corpus sentences. So `buildSignalPrompt` takes the prompt text as an argument, and
`scripts/build-prompts.mjs` copies the `.md` file into a Worker module as one JSON-escaped
string. A test fails when the generated module and the `.md` file differ.
Rejected: importing `.md` directly (wrangler needs a Text rule, Node and keen-mcp cannot import
it, Vite needs `?raw`); a generated module inside `packages/engine/src` (puts corpus text in
engine code).

## Components and Interfaces

```ts
// packages/engine/src/prompt.ts
export type PromptMessage = Readonly<{ role: "system" | "user" | "assistant"; content: string }>;
export type WindowItem = AnalyzeRequest["window"][number];          // { id, t, text }, redacted
export function renderTranscript(window: readonly WindowItem[], lang: AnalyzeRequest["lang"]): string;
export function buildSignalPrompt(input: Readonly<{
  systemPrompt: string; window: readonly WindowItem[]; lang: AnalyzeRequest["lang"];
}>): readonly PromptMessage[];
export function buildRepairMessages(
  prior: readonly PromptMessage[], badOutput: string, issues: string,
): readonly PromptMessage[];

// packages/engine/src/model-output.ts
export type ModelParse =
  | Readonly<{ ok: true; signals: readonly Signal[]; droppedUnknown: number; droppedInvalid: number }>
  | Readonly<{ ok: false; issues: string }>;
export function parseModelOutput(raw: string): ModelParse;
```

`renderTranscript` produces `<transcript lang="hi">`, one line per utterance as `[<id>] <text>`,
then `</transcript>`. Both `id` and `text` pass through `escapeTranscript`. `parseModelOutput`
sets `source: "llm"` on every signal. It returns `ok: false` when the text is not JSON, the
envelope is not `{ signals: unknown[] }`, or the array is non-empty and every item failed for a
reason other than an unknown type. Items with an unknown `type` are dropped and counted; other
invalid items are dropped and counted. `issues` holds zod paths and messages only, at most 500
characters, never input values.

```ts
// apps/worker/src/ai/types.ts
export type ProviderId = "groq" | "workers_ai";
export type FailureKind = "timeout" | "rate_limited" | "http_error" | "network" | "bad_shape";
export type Outcome = "ok" | "timeout" | "rate_limited" | "schema_error" | "http_error";   // D15
export function outcomeOf(kind: FailureKind | "parse_failed" | null): Outcome;
// null → ok; network → http_error; bad_shape, parse_failed → schema_error
export type CompletionResult =
  | Readonly<{ ok: true; text: string }>
  | Readonly<{ ok: false; kind: FailureKind; retryAfterS?: number }>;
export interface ProviderClient {
  readonly id: ProviderId;
  readonly model: string;
  complete(messages: readonly PromptMessage[], signal: AbortSignal): Promise<CompletionResult>;
}
export type Attempt = Readonly<{
  provider: ProviderId | "lexicon"; model: string; latencyMs: number;
  ok: boolean; degraded: boolean; retry: boolean; outcome: Outcome;
}>;

// apps/worker/src/ai/groq.ts
export function createGroqClient(deps: Readonly<{ fetch: typeof fetch; apiKey: string; model: string }>): ProviderClient;
// apps/worker/src/ai/workers-ai.ts
export function createWorkersAiClient(deps: Readonly<{ ai: Pick<Ai, "run">; model: string }>): ProviderClient;

// apps/worker/src/ai/cooldown.ts
export interface Cooldown { isCooling(id: ProviderId, now: number): boolean; coolFor(id: ProviderId, now: number, seconds: number): void }
export function createCooldown(): Cooldown;   // one per isolate, created in index.ts

// apps/worker/src/ai/router.ts
export interface CallBudget { tryConsume(): Promise<boolean> }   // one model call
export type RouterDeps = Readonly<{
  providers: readonly ProviderClient[]; budget: CallBudget; cooldown: Cooldown;
  now: () => number; timeoutMs: number; systemPrompt: string;
}>;
export type RouteResult = Readonly<{ response: AnalyzeResponse; attempts: readonly Attempt[] }>;
export function routeAnalyze(deps: RouterDeps, req: AnalyzeRequest): Promise<RouteResult>;
```

Provider clients never throw. Groq: `POST https://api.groq.com/openai/v1/chat/completions` with
`{ model, messages, response_format: { type: "json_object" }, temperature: 0,
max_completion_tokens }`, plus `reasoning_effort: "low"` only if task 1.3 confirms it. HTTP 429
maps to `rate_limited` with `retry-after` (default 30 s, cap 60 s). The response body is parsed
with `GroqChatSchema`; the API key appears only in the `Authorization` header. Workers AI:
`ai.run(model, input, { signal })` raced against the abort signal, because the binding may
ignore it; the output is normalised to text by `WorkersAiOutputSchema`.

**Router algorithm** (per request, providers in order, skipping any that is cooling):
1. `budget.tryConsume()`; if false, stop calling models.
2. Create `AbortSignal.timeout(2500)` shared by this provider's first attempt and its repair.
3. `complete(buildSignalPrompt(...))`. On `rate_limited`, cool the provider and go to the next.
   On any other failure, go to the next.
4. `parseModelOutput`. If `ok: false`, the signal has not fired and the budget allows, send
   `buildRepairMessages(prior, text, issues)` once. A second failure goes to the next provider.
5. On success, `groundSignals(signals, window)` and return with `degraded: false`.
6. If no provider succeeded: `signals: []`, `provider: "lexicon"`, `model: "none"`,
   `degraded: true`. The station's own lexicon pass supplies signals.

Every path ends in `AnalyzeResponseSchema.parse`. If that throws (a bug), the route logs the
error kind and returns the step-6 response instead.
Rejected: running the lexicon in the Worker (duplicates the station's pass and bundles lexicon
JSON into the Worker); a 2.5 s timeout per attempt (worst case 10 s per request).

```ts
// apps/worker/src/limits/counter-store.ts
export type LimitCheck = Readonly<{ key: string; windowStart: number; limit: number; expiresAt: number }>;
export interface CounterStore { tryConsume(checks: readonly LimitCheck[]): Promise<readonly boolean[]> }
// limits/d1-counter-store.ts: createD1CounterStore(db: D1Database): CounterStore
// limits/memory-counter-store.ts: createMemoryCounterStore(): CounterStore  (tests only)
// limits/policy.ts
export const LIMITS = {
  analyzePerSessionMinute: { limit: 30, windowMs: 60_000 },
  analyzePerIpDay: { limit: 600, windowMs: 86_400_000 },
  modelCallsPerSession: { limit: 40, windowMs: null },     // whole life of a sessionId
  labPerIpHour: { limit: 60, windowMs: 3_600_000 },
} as const;
export function windowStart(now: number, windowMs: number | null): number;   // UTC floor; 0 when null
// limits/client-key.ts: HMAC-SHA256(LINK_HMAC_KEY, "rate-ip:" + ip), base64url, 22 chars
export function clientKey(ip: string, hmacKey: string): Promise<string>;
```

The D1 store runs one batch of statements, each atomic:
`INSERT INTO rate_limits(key, window_start, count, expires_at) VALUES (?1, ?2, 1, ?4) ON
CONFLICT(key, window_start) DO UPDATE SET count = count + 1 WHERE count < ?3 RETURNING count`.
No returned row means the check failed. `expires_at` is the window end, or creation plus 2 days
for whole-session rows; the daily cron deletes expired rows. A session-wide window (not a UTC
day) matters because 00:00 UTC is 05:30 IST, inside the hours people take calls. The session key
is always the `sessionId` from the verified station token; a body `sessionId` that differs is a 400.
Rejected: the Workers rate-limiting binding (counts per location and approximately, so it cannot
promise P19); a Durable Object counter (couples this spec to `SessionRoom`; D1 already exists).

```ts
// apps/worker/src/telemetry.ts
export function writeTelemetry(db: D1Database, rows: readonly TelemetryRow[]): Promise<void>;
// apps/worker/src/lab/summary.ts
export function summarise(rows: readonly TelemetryRow[], now: number): LabSummary;
// apps/worker/src/app.ts
export type AppDeps = Readonly<{ fetch: typeof fetch; now: () => number; cooldown: Cooldown;
  counterStore: (env: Env) => CounterStore; systemPrompt: string }>;
export function createApp(deps?: Partial<AppDeps>): Hono<AppEnv>;
```

## Data Models

```ts
// Request and response: AnalyzeRequestSchema / AnalyzeResponseSchema from @keen/engine (api.ts).
// apps/worker/src/ai/schemas.ts (provider boundary)
export const GroqChatSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
});
export const WorkersAiOutputSchema = z.unknown();   // narrowed in task 1.2 to the confirmed shape
// packages/engine/src/model-output.ts
const EnvelopeSchema = z.object({ signals: z.array(z.unknown()).max(32) });
const ModelSignalSchema = SignalSchema.omit({ source: true });
// apps/worker/src/telemetry.ts
export const TelemetryRowSchema = z.object({
  ts: z.int().nonnegative(), route: z.literal("analyze"),
  provider: z.enum(["groq", "workers_ai", "lexicon"]), model: z.string().max(64),
  latencyMs: z.int().nonnegative(), ok: z.boolean(), degraded: z.boolean(), retry: z.boolean(),
  outcome: z.enum(["ok", "timeout", "rate_limited", "schema_error", "http_error"]),
});
// packages/engine/src/ops-api.ts
export const HealthResponseSchema = z.object({
  ok: z.literal(true), service: z.literal("keen"), version: z.string(),
  providers: z.object({
    groq: z.object({ configured: z.boolean(), model: z.string() }),
    workersAi: z.object({ configured: z.boolean(), model: z.string() }),
  }),
});
const ProviderStats = z.object({ calls: z.int(), ok: z.int(), retries: z.int(),
  outcomes: z.record(z.enum(["ok", "timeout", "rate_limited", "schema_error", "http_error"]), z.int()),
  p50Ms: z.int().nullable(), p95Ms: z.int().nullable() });
export const LabResponseSchema = z.object({ ok: z.literal(true), windowHours: z.literal(24),
  providers: z.record(z.enum(["groq", "workers_ai", "lexicon"]), ProviderStats),
  degradedResponses: z.int(), totalResponses: z.int() });
```

```sql
-- 0001_telemetry.sql: one row per model attempt, plus one per lexicon-only response
CREATE TABLE telemetry (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, route TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('groq','workers_ai','lexicon')),
  model TEXT NOT NULL, latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
  ok INTEGER NOT NULL CHECK (ok IN (0,1)), degraded INTEGER NOT NULL CHECK (degraded IN (0,1)),
  retry INTEGER NOT NULL CHECK (retry IN (0,1)),
  outcome TEXT NOT NULL CHECK (outcome IN ('ok','timeout','rate_limited','schema_error','http_error')));
CREATE INDEX telemetry_ts ON telemetry (ts);
-- 0003_stations.sql belongs to guardian-switchboard
-- 0002_rate_limits.sql
CREATE TABLE rate_limits (key TEXT NOT NULL, window_start INTEGER NOT NULL,
  count INTEGER NOT NULL, expires_at INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)) WITHOUT ROWID;
CREATE INDEX rate_limits_expires ON rate_limits (expires_at);
```

## Correctness Properties

### Property P14: every provider outcome yields a schema-valid response
*For any* sequence of provider outcomes (valid JSON, broken JSON, wrong envelope, unknown enum
values, ungrounded evidence, a hang past the timeout, HTTP 429, HTTP 5xx, a thrown network
error, a thrown binding error) and any valid request, `POST /api/analyze` answers 200 with a
body that `AnalyzeResponseSchema` accepts, and `degraded` is true exactly when no provider
succeeded.
**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 5.1**

### Property P15: unknown signal types are dropped
*For any* model output mixing known `SignalType` values with arbitrary other strings, every
returned signal has a type in `SignalType`, and every known, schema-valid, grounded item survives.
**Validates: Requirements 5.2, 5.3**

### Property P16: the transcript block cannot be closed from inside
*For any* window whose ids and texts contain `</transcript>` in any letter case, with spaces or
attributes, or split across utterances, the only substring of the user message from
`buildSignalPrompt` that matches `/<\/\s*transcript\b[^>]*>/i` is its last line.
**Validates: Requirements 2.2, 2.3**

### Property P19: the rate limiter never admits more than the limit
*For any* sequence of `tryConsume` calls over any keys, limits and timestamps, the number of
admitted calls for each `(key, windowStart)` is at most its limit, and a call is refused only
when that window already holds `limit` admissions or another check in the same batch failed.
**Validates: Requirements 6.1, 6.2, 6.3, 6.5**

P10 is also checked at the router boundary: for any window, including digit runs split across
utterances, no message passed to a provider contains a run of 6 or more digits (Requirement 3.2).

## Error Handling

| Case | Behaviour |
|---|---|
| Missing, forged, guardian-role or expired station token | 401 "Keen needs to start listening again to check this call." before the body is read |
| Body not JSON, wrong content type, over 16 KB, fails `AnalyzeRequestSchema`, `sessionId` mismatch | 400 / 415 / 413, `{ ok: false, error }` calm sentence |
| Rate limit exceeded | 429, `{ ok: false, error: "Keen is checking a lot of calls right now. It will keep listening on this device." }` |
| Model-call cap reached | 200, lexicon-only, `degraded: true` |
| Provider timeout, 5xx, network, bad shape | next provider; logged as `{ route, provider, kind }` |
| Groq 429 | cool Groq for `retry-after` (≤ 60 s) in this isolate, next provider, no tight retry |
| D1 unavailable for limits | fail closed for models: lexicon-only `degraded: true`, log `limits_unavailable` |
| D1 unavailable for telemetry | log `telemetry_failed`; the response is unaffected |
| Secret missing | Groq skipped; health shows `configured: false` |

Logs never include window text, evidence, model output, request bodies, IPs or keys.
Workers free plan allows 10 ms CPU per request; zod parsing, redaction and HMAC must fit (task
4.6 measures it).

## Testing Strategy

- **Unit (Vitest):** prompt builder, model-output parser, each provider client with a fake
  `fetch` / fake `AI`, router with scripted fake providers, policy windows, `summarise`.
- **Property (fast-check, ≥ 100 runs):** P14 on the route with generated provider outcomes; P15
  on `parseModelOutput` + grounding; P16 on `buildSignalPrompt` with hostile ids and texts,
  Devanagari, Tamil and very long windows; P19 on the memory store and on the D1 store.
- **Integration:** the D1 store and migrations run against `node:sqlite` through a small
  D1-shaped adapter in `apps/worker/test/support/sqlite-d1.ts`, so the real SQL is tested.
  Routes run through `createApp(deps).request(...)` with a fake execution context.
- **Live checks (manual, recorded):** one call per provider from `wrangler dev`; IDs, latency
  and token usage go to docs/DECISIONS.md.
- **E2E:** covered by the Replay flow in the station spec; this spec adds none.
- Coverage target 80% of lines in `apps/worker/src/ai`, `limits`, `routes` and the two engine files.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **Lexicon-only lives in the station.** Rejected: Worker-side lexicon (duplicate work, bigger bundle).
2. **2.5 s budget per provider, shared with the repair.** Rejected: per attempt (10 s worst case).
3. **Rate limits in D1 with atomic upserts.** Rejected: rate-limiting binding (approximate); DO counter (coupling).
4. **IP stored only as an HMAC.** Rejected: raw IP or plain SHA-256 (IPv4 is easy to brute-force).
5. **Prompt generated into the Worker.** Rejected: `.md` imports; generated module in engine src.
6. **`/api/analyze` requires a station token (D15, replaces the v1 "no token" draft).** Replay
   creates a demo session to get one. The route checks MAC and expiry only. Rejected: no token
   (forged `sessionId`s reset the 40-call cap); asking the room whether the session is live (one
   Durable Object request per analyze call against the 100,000/day quota).
7. **`outcome` column in telemetry (D15).** Rejected: deriving the failure from `ok` and `retry`
   (cannot tell a timeout from a 429, which is what /lab needs to show).
