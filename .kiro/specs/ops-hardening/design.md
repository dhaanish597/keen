# Design: Ops hardening

## Overview

Two layers and a set of checks. **Static responses** (the web app) get their headers from
`apps/web/public/_headers`, because the Worker does not run for them. **API responses** pass
through one Hono middleware that looks up the route policy and applies security headers, the
Origin rule and the body limit before any handler runs. Around both: a content-free logger,
`EnvSchema`, build checks (`check-csp`, `check-boundaries`), a predeploy gate, a daily monitor, a
fresh-clone job, three agent audits and the `/lab` panel.

Names used and not redefined: `LIMITS`, `clientKey`, `buildCheck` (`apps/worker/src/limits/`);
`verifyToken`, `isAllowedOrigin` (guardian-switchboard); `HealthResponseSchema`,
`LabResponseSchema`, `AnalyzeResponseSchema` (engine); `api.error.*` strings
(`packages/engine/locales/en.json`); `resolveText`, `T`, viewer scope (calm-accessibility).

## Architecture

```
browser ──▶ Cloudflare ──┬─ static file ─▶ ASSETS (+ _headers: CSP, nosniff, HSTS, COOP, Permissions-Policy)
                         └─ /api/*, /ws/* ─▶ Worker: app.use("*", policyMiddleware)
                                              1 security headers (also on errors)
                                              2 policy lookup (none → 404 envelope)
                                              3 Origin rule        → 403
                                              4 body limit         → 413
                                              5 EnvSchema (cached) → 503 when a needed secret is missing
                                              ▼
                                            route handler (auth, rate limits, zod) ─▶ log(event) only
GitHub Actions: ci.yml (+ check-csp, check-boundaries) · monitor.yml (daily) · fresh-clone.yml (weekly)
```

| File | Role |
|---|---|
| `apps/web/public/_headers` | Static headers and CSP (copied to `dist` by Vite) |
| `apps/worker/src/policy/routes.ts` | `ROUTE_POLICY` table and `matchPolicy(method, path)` |
| `apps/worker/src/policy/middleware.ts` | The five steps above |
| `apps/worker/src/policy/headers.ts` | API header set |
| `apps/worker/src/policy/origin.ts` | `originVerdict(method, headers, host)` (pure) |
| `apps/worker/src/env.ts` | `EnvSchema`, `parseEnv` cached per isolate |
| `apps/worker/src/log.ts` | `LogEventSchema`, `log()` |
| `apps/worker/src/errors.ts` | `apiError(status, key)` from the `api.error.*` strings |
| `scripts/check-csp.mjs`, `scripts/check-boundaries.mjs`, `scripts/boundaries-allow.json` | Build and source checks |
| `scripts/predeploy.mjs`, `scripts/monitor.mjs`, `scripts/monitor/window.en.json` | Deploy gate, monitor and its fixture |
| `scripts/smoke-limits.mjs`, `scripts/fresh-clone.mjs` | Local-only checks |
| `.github/workflows/{monitor,fresh-clone}.yml` | Scheduled jobs |
| `.kiro/agents/security-reviewer.json`, `prompts/security-reviewer.md` | Project security agent |
| `apps/web/src/lab/{LabPage.tsx,LabTable.tsx,lab-client.ts,lab-view.ts}` | `/lab` panel |

### Static headers
```
/*
  Content-Security-Policy: default-src 'none'; script-src 'self' 'sha256-<boot>'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; upgrade-insecure-requests
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000
  Permissions-Policy: microphone=(self), screen-wake-lock=(self), camera=(), geolocation=(), payment=(), usb=()
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/sw.js
  Cache-Control: no-cache
```
`'sha256-<boot>'` is the calm-accessibility boot script. `vite-plugin-pwa` is set to
`injectRegister: "script"` so registration is an external file, not inline. React sets `style`
through the CSSOM, which `style-src` does not block, so `'unsafe-inline'` is not needed; the E2E
sweep proves it by failing on any console message about the Content Security Policy.
`media-src blob:` covers the family recording played from IndexedDB (D35); `img-src data:` covers
the QR code. The Telegram link is a navigation and needs no directive.
Rejected: `run_worker_first: true` with headers set in the Worker (every asset request would count
against the 100,000 Worker requests a day); `'unsafe-inline'` for scripts; a CSP report endpoint
(more Worker requests and a place where page URLs, which may hold fragments, could be logged;
fragments are not sent, but the endpoint adds surface for no gain over the E2E check).

### Route policy

```ts
// policy/routes.ts
export type AuthKind = "none" | "station" | "station_credential" | "guardian" | "admin" | "telegram";
export type OriginRule = "browser" | "ws" | "exempt";      // browser: 3.1/3.2; ws: must match; exempt: webhook
export type RoutePolicy = Readonly<{
  method: "GET" | "POST" | "DELETE"; path: string;         // Hono pattern, e.g. /api/stations/me/guardians/:gid
  auth: AuthKind; origin: OriginRule; bodyLimit: number;   // bytes; 0 = no body allowed
  limits: readonly (keyof typeof LIMITS)[] | Readonly<{ exempt: string }>;
  cache: "no-store" | "public-60";
}>;
export const ROUTE_POLICY: readonly RoutePolicy[];
export function matchPolicy(method: string, path: string): RoutePolicy | null;
```
Rows today: `GET /api/health` (exempt: reads only env), `POST /api/analyze` (16 KB),
`GET /api/lab`, `POST /api/stations` (2 KB), `GET /api/stations/me`,
`POST /api/stations/me/pairing-codes`, `DELETE /api/stations/me/guardians/:gid`,
`DELETE /api/stations/me`, `POST /api/pair` (2 KB), `GET /api/guardian/live`,
`DELETE /api/guardian/me`, `POST /api/sessions` (2 KB), `GET /ws/sessions/:id` (origin `ws`),
plus the Graveyard, séance status and Telegram webhook (64 KB, origin `exempt`) rows when those
specs add the routes. A test compares `createApp().routes` (method and path, ignoring the
`/api/*` fallback and middleware) with `ROUTE_POLICY` both ways.
Rejected: registering routes from the table (rewrites every route module in the last week); a
checklist in the README (nothing fails when it goes stale).

```ts
// policy/origin.ts (pure)
export type OriginVerdict = "allow" | "deny";
export function originVerdict(input: Readonly<{ method: string; rule: OriginRule;
  origin: string | null; secFetchSite: string | null; host: string }>): OriginVerdict;
```
`exempt` → allow. `ws` → allow only if `isAllowedOrigin(origin, host)`. `browser`: GET and HEAD
allow; other methods deny if `secFetchSite === "cross-site"` or `origin` is present and not
allowed; no `Origin` and no `Sec-Fetch-Site` → allow (a non-browser client, judged by its token).
No cookies exist, so this is defence in depth, not CSRF protection by itself.

The body limit uses Hono's `bodyLimit` helper with the entry's size, which checks
`Content-Length` and counts streamed bytes, so a chunked body cannot bypass it. Its error handler
returns `apiError(413, "api.error.too_large")` (new key, all three locale files).

```ts
// env.ts
export const EnvSchema = z.object({
  LINK_HMAC_KEY: z.string().min(32).optional(), GROQ_API_KEY: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(), TELEGRAM_WEBHOOK_SECRET: z.string().min(16).optional(),
  APP_VERSION: z.string().max(32),
}).loose();          // bindings (DB, AI, ASSETS, SESSION_ROOM) are typed by wrangler, checked by presence
export type NeededSecret = "LINK_HMAC_KEY" | "TELEGRAM_BOT_TOKEN" | "TELEGRAM_WEBHOOK_SECRET";
```
Each policy row lists the secrets it needs (derived from `auth` and its limits: any client-key
limit needs `LINK_HMAC_KEY`). Missing → 503 `api.error.not_ready` and `log({ event:
"env_missing", kind: "<field name>" })`. This replaces the `?? ""` fallback in
`apps/worker/src/routes/lab.ts:15`.

```ts
// log.ts
export const LogEventSchema = z.object({
  event: z.enum(LOG_EVENTS),                        // closed list, e.g. unhandled, limits_unavailable,
  route: z.string().max(48).optional(),             // telemetry_failed, room_state_invalid, env_missing
  kind: z.string().regex(/^[A-Za-z_]{1,40}$/).optional(),
  status: z.int().optional(), provider: z.enum(["groq", "workers_ai", "lexicon", "telegram"]).optional(),
  model: z.string().max(64).optional(), latencyMs: z.int().nonnegative().optional(),
  outcome: z.string().max(24).optional(), count: z.int().nonnegative().optional(),
}).strict();
export function log(e: LogEvent, sink?: (line: string) => void): void;   // invalid → { event: "log_rejected" }
```
`route` is the policy pattern, never the raw path. `kind` is an error's `name` or a fixed
reason. The `onError` handler becomes `log({ event: "unhandled", route, kind: error.name })`.
Existing `console.*` calls in `src/` (app, stations, room, session-room, telegram, ai, telemetry,
routes) move to `log`; `check-boundaries` also fails on any `console.` outside `log.ts`.

### Boundary inventory

| Boundary | Where | Schema |
|---|---|---|
| Analyze, sessions, stations, pair, Graveyard bodies | routes | `AnalyzeRequestSchema`, switchboard and Graveyard schemas |
| Path params (`:id`, `:gid`) and query (`role`) | ws, stations | `SessionIdSchema`, `IdSchema`, `z.enum` |
| `Authorization`, `Sec-WebSocket-Protocol`, `X-Telegram-Bot-Api-Secret-Token` | auth helpers | token parsers, constant-time HMAC verify |
| `Origin`, `Sec-Fetch-Site`, `CF-Connecting-IP` | policy, limits | `originVerdict`; IP as an opaque string into `clientKey` only |
| WebSocket messages, both directions | room | room message schemas, 4 KB cap before parse |
| Durable Object RPC arguments and stored state | room | `init`/`addGuardian` schemas; `room_state_invalid` |
| D1 rows read | stores, lab, Graveyard | row schemas per table |
| Groq, Workers AI, Telegram responses | providers, telegram client | `GroqChatSchema`, `WorkersAiOutputSchema`, Telegram schemas |
| Worker `env` | middleware | `EnvSchema` |
| `localStorage`, `sessionStorage`, IndexedDB | web stores | `SettingsSchema`, `ViewerSettingsSchema`, `PersistSnapshotSchema`, the-keen schemas |
| `fetch` responses in the browser | web clients | `AnalyzeResponseSchema`, `LabResponseSchema`, switchboard schemas |
| URL fragments (séance and demo links) | séance | fragment token parser |

`check-boundaries` parses `apps/*/src/**/*.{ts,tsx}` with oxc-parser (already used by
`check-size`) and flags the source calls of Requirement 6.2 whose result is not passed, directly
or through one local variable, to `.parse` or `.safeParse` in the same function. It is a
heuristic, so `boundaries-allow.json` lists each exception with file, function and reason.

### Deploy path
`scripts/predeploy.mjs` (injected `exec` for tests) checks, in order: on `main`, clean tree,
`HEAD` equals `origin/main`; `node scripts/check-locales.mjs`; `wrangler secret list` names include
`LINK_HMAC_KEY`, `GROQ_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (it reads the JSON
names and never prints the output); `wrangler d1 migrations list keen --remote` shows nothing
pending. The root `deploy` script becomes `node scripts/predeploy.mjs && pnpm build && pnpm
check-csp && pnpm check-dist-pending && pnpm --filter @keen/worker run deploy && node
scripts/monitor.mjs --base https://keen.keen-operator.workers.dev`.
Before migrations the owner runs `wrangler d1 time-travel info keen` and logs the bookmark.
Rejected: `wrangler d1 export` to a file (the dump holds Telegram chat IDs, D14; Time Travel is
free and keeps nothing on the laptop).

### Monitor
```
1 GET /api/health        → HealthResponseSchema, ok true
2 GET /                  → 200 text/html, CSP equal to the one in apps/web/public/_headers
3 POST /api/sessions     → { mode: "demo" } → station token (masked at once with ::add-mask::)
4 POST /api/analyze ×3   → windows of 1, 2 and 3 lines from scripts/monitor/window.en.json, Bearer token
                           → AnalyzeResponseSchema; record provider, degraded, latency
5 summary                → $GITHUB_STEP_SUMMARY table, no tokens, no links, no window text
```
Daily cost: 1 of the 20 sessions for the runner's IP, 3 of 40 model calls for that session, at most
3 Groq requests of 1,000 a day. The demo room deletes itself on its 60-minute alarm.
```yaml
# .github/workflows/monitor.yml
on: { schedule: [{ cron: "23 2 * * *" }], workflow_dispatch: {} }
permissions: { contents: read }
jobs:
  monitor:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:   # checkout@v7, pnpm/action-setup@v6, setup-node@v7 (.nvmrc), pnpm install --frozen-lockfile
      - run: node scripts/monitor.mjs --base https://keen.keen-operator.workers.dev
```
GitHub emails the workflow's owner when a scheduled run fails; no secret or token is needed.
Rejected: an uptime service (another account); Cloudflare health checks (paid plans).

### Fresh clone
`scripts/fresh-clone.mjs` clones the local repository's committed state (`git clone <repo root>
<tmp>/keen-fresh-<ts>`), unsets `KEEN_*` and keychain access for the child processes, runs install,
test and build, and writes the report with each step's exit code and duration. The workflow clones
`${{ github.server_url }}/${{ github.repository }}` anonymously, which also proves the repo is public.

### Agents
`security-reviewer.json`: model `claude-opus-5.5`, tools `read`, `write`, `shell`; writes allowed
only to `.kiro/reports/**`; shell allowed for `rg *`, `grep *`, `git log*`, `git diff*`,
`git show*`, `node scripts/secret-scan.mjs`, `node scripts/check-*.mjs` and
`curl -sI https://keen.keen-operator.workers.dev*`; resources: steering, this spec,
`skill://security-review`, `skill://agent-security-hardening`. Its prompt: check each requirement
here, HMAC and constant-time verification, token transport (D15), the Telegram webhook secret,
SSRF (no user-supplied URLs are fetched), dependency pins, the CSP and `_headers` on the live site;
rate findings Critical to Low with file and line; fix nothing. Headless runs of all three auditors
use `kiro-cli chat --no-interactive --agent-engine v3 --trust-workspace --agent <name>` (D9).

### /lab panel
```ts
// lab/lab-view.ts (pure)
export type LabRow = Readonly<{ provider: "groq" | "workers_ai" | "lexicon"; calls: string; okShare: string;
  retries: string; outcomes: readonly Readonly<{ key: string; count: string }>[]; p50: string; p95: string }>;
export function labView(r: LabResponse, lang: Lang): Readonly<{ rows: readonly LabRow[];
  degradedShare: string; total: string; empty: boolean }>;
```
Numbers use `Intl.NumberFormat(lang)`; a null or zero denominator gives "–". `LabPage` fetches once
on mount and on Refresh (disabled while loading), uses the viewer scope, and renders `LabTable`
(caption `lab.caption`, `th scope="col"` and `scope="row"`), `lab.ladder` (Groq, then Workers AI,
then the on-device word list) and `lab.includes` (Replay and the daily monitor). Route `lab` joins
`apps/web/src/routes.ts`, linked from the footer.

## Correctness Properties

### Property P56: every API answer has the headers and a safe envelope
*For any* method, path under `/api/` (registered or not) and request (any headers, any body up to
twice its limit, containing content markers), the response carries the API header set and no CORS
header; every non-2xx body is `{ ok: false, error }` with `error` from the `api.error.*` strings;
and no response contains a content marker.
**Validates: Requirements 1.6, 1.7, 7.1, 7.2, 7.3**

### Property P57: the Origin rule admits only what it should
*For any* method, route rule, `Origin` value (absent, own, local, other, malformed) and
`Sec-Fetch-Site` value, `originVerdict` allows exactly the cases in the design, and through the
app a denied request gets 403 without its handler, body read or limit check running.
**Validates: Requirements 2.1, 2.2, 2.3**

### Property P58: oversized bodies never reach a parser
*For any* route and body longer than its policy limit, sent with or without `Content-Length`, the
response is 413 and no schema parse, D1 call, Durable Object call or provider call happens.
**Validates: Requirements 5.1, 5.2**

### Property P59: no request content reaches a log
*For any* request to any route with content markers in body, query, path parameters, headers or
WebSocket messages, and any provider or D1 failure injected along the way, no line written by
`log` contains a marker, and every line parses with `LogEventSchema`.
**Validates: Requirements 7.4, 7.5, 7.6**

### Property P60: the /lab panel never shows a broken number
*For any* response that `LabResponseSchema` accepts (zero calls, null latencies, missing outcome
keys, very large counts) and any language, every string in `labView` is non-empty and contains no
"NaN", "undefined", "null" or "Infinity".
**Validates: Requirements 11.1, 11.4**

## Error Handling

| Case | Behaviour |
|---|---|
| Unknown `/api/*` path or method | 404 envelope `api.error.not_found` |
| Disallowed Origin / cross-site fetch | 403 `api.error.forbidden` before the body |
| Body too large | 413 `api.error.too_large` |
| Needed secret missing | 503 `api.error.not_ready`; `env_missing` with the field name |
| Unhandled exception | 500 `api.error.server`; `unhandled` with route pattern and error name |
| Monitor check fails | Job fails; summary names the step and status, nothing else |
| Predeploy check fails | Deploy stops before building; message names the check |
| `/api/lab` 429 or failure | Calm panel message, Refresh stays available |

## Testing Strategy

- **Unit:** `originVerdict`, `matchPolicy`, `apiError`, `EnvSchema`, `log` rejection,
  `labView`, `check-csp` and `check-boundaries` on fixture folders, `predeploy` with a fake `exec`,
  `monitor` against a fake server.
- **Property (fast-check, ≥ 100 runs):** P56 to P59 through `createApp(deps).request` with fake
  stores and providers and a log sink; P60 on `labView` with generated responses.
- **Route tests:** one per limit in `LIMITS` at the boundary (N admitted, N+1 → 429); the policy
  registry test against `createApp().routes`.
- **E2E:** the calm-accessibility sweep fails on any CSP console message, in Chromium and WebKit;
  `tests/e2e/lab.spec.ts` for the panel with axe.
- **Manual (owner, logged):** one invocation log entry inspected; Time Travel bookmark; first
  monitor run; fresh-clone report; the three agent reports.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **Static headers in `_headers`, API headers in middleware.** Rejected: Worker-first for assets.
2. **One route policy table checked against the registered routes.** Rejected: table-driven
   registration; README checklist.
3. **Missing Origin is a non-browser client.** Rejected: requiring Origin on every POST (breaks the
   monitor and the Telegram webhook, and proves nothing about non-browser callers).
4. **Closed log schema.** Rejected: reviewing `console.*` calls by hand.
5. **Monitor uses a demo session.** Rejected: a stored monitor token (a secret in Actions).
6. **D1 Time Travel before migrations.** Rejected: `wrangler d1 export` to a file.
7. **Project `security-reviewer` on Opus.** Rejected: the global agent (no report path, no Keen
   context).
