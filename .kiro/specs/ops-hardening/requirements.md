# Requirements: Ops hardening

## Introduction

This spec makes the deployed Keen safe to leave running through judging, and makes that
checkable: security headers and a strict CSP, Origin checks, rate and size limits verified route
by route, audits of zod boundaries, the error envelope and log content, environment validation,
D1 migrations and the deploy path, a daily monitor that needs no secret, a fresh-clone test,
agent audits, and the `/lab` panel, which no other spec owns. Routes and limits specified
elsewhere stay there (ai-signal-layer, guardian-switchboard, replay-graveyard, seance-view); this
spec adds the cross-cutting layer. Requirements-First; correctness properties are in `design.md`.

## Glossary

- **Static response**: a file served by Workers static assets without running the Worker. Only
  `_headers` can change its headers (Cloudflare docs, Static Assets → Headers).
- **API response**: any response from the Worker code, for `/api/*` and `/ws/*`.
- **Route policy**: the entry in `ROUTE_POLICY` for one method and path: auth, Origin rule, body
  limit, rate limits or a written exemption, and cache rule.
- **Allowed Origin**: the Worker's own origin, or a `localhost` or `127.0.0.1` origin when the
  request host is also local (guardian-switchboard 8.2).
- **Content marker**: a random string put into a request by a test to detect echoes and leaks.
- **Monitor**: the scheduled workflow `.github/workflows/monitor.yml`.

## Requirements

### Requirement 1: Security headers and CSP

**User Story:** As a parent, I want the Keen page and API locked down, so that no injected script
or other site can read what my call says.

#### Acceptance Criteria

1. `apps/web/public/_headers` SHALL apply to `/*` a `Content-Security-Policy` with
   `default-src 'none'`, `script-src 'self'` plus only the hashes of inline scripts in the build,
   `style-src 'self'`, `img-src 'self' data: blob:`, `font-src 'self'`, `connect-src 'self'`,
   `media-src 'self' blob:`, `manifest-src 'self'`, `worker-src 'self'`, `base-uri 'none'`,
   `form-action 'self'`, `frame-ancestors 'none'` and `object-src 'none'`.
2. THE same file SHALL set `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
   `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security: max-age=31536000`, and
   `Permissions-Policy` allowing `microphone` and `screen-wake-lock` for self only and denying
   camera, geolocation, payment and USB.
3. THE CSP SHALL contain no `'unsafe-inline'`, `'unsafe-eval'`, wildcard or other origin, AND Web
   Speech SHALL need no `connect-src` entry.
4. `pnpm check-csp` SHALL fail WHEN an inline `<script>` or `<style>` in `apps/web/dist/*.html` has
   no matching hash in the CSP, WHEN the CSP lists a hash with no matching script, or WHEN
   `_headers` is missing from `dist`; CI and `pnpm deploy` SHALL run it after the build.
5. THE built app SHALL cause no CSP violation on any key route in Chromium and WebKit, including
   the same-origin WebSocket under `connect-src 'self'`.
6. EVERY API response SHALL carry `Content-Security-Policy: default-src 'none';
   frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
   `Cross-Origin-Resource-Policy: same-origin` and, unless its route policy says otherwise,
   `Cache-Control: no-store` (P56).
7. NO API response SHALL carry `Access-Control-Allow-Origin` or any other CORS header.

### Requirement 2: Origin checks

**User Story:** As a parent, I want another website unable to act as my station.

#### Acceptance Criteria

1. WHEN a `POST`, `PUT`, `PATCH` or `DELETE` to `/api/*` carries an `Origin` that is not allowed,
   or `Sec-Fetch-Site: cross-site`, THE Worker SHALL answer 403 before reading the body (P57).
2. A request with no `Origin` and no `Sec-Fetch-Site` SHALL be treated as a non-browser client
   and judged by its token alone, AND the Telegram webhook SHALL be exempt and rely on its secret.
3. WebSocket upgrades SHALL keep guardian-switchboard's rule: a missing or disallowed `Origin` is
   403 (P57).

### Requirement 3: Route policy registry

**User Story:** As the owner, I want every route's protections in one table, so that a new route
cannot ship without them.

#### Acceptance Criteria

1. `apps/worker/src/policy/routes.ts` SHALL hold a `ROUTE_POLICY` entry for every method and path
   the app registers, AND a test SHALL fail WHEN a registered route has no entry or an entry has
   no route.
2. EVERY entry SHALL name at least one rate limit from `LIMITS`, or a written exemption (only
   `GET /api/health`, whose handler reads only `env`, per ai-signal-layer).
3. Origin, body limit and security headers SHALL be applied by middleware from the entry, not by
   each handler.

### Requirement 4: Rate limits verified

**User Story:** As the owner, I want proof that each limit holds, so that a busy day or a script
cannot burn the free quotas.

#### Acceptance Criteria

1. FOR every limit in `LIMITS` (including sessions 20 per client key per day, stations 10 per day,
   analyze 30 per session per minute and 600 per client key per day, the 40 model calls per
   session, lab 60 per hour, Graveyard 1 per session and 5 per client key per day, and the
   pairing, séance status and admin limits), a route test SHALL admit exactly the limit and answer
   the next request with 429 and the calm `api.error.rate_limited` sentence.
2. Client keys SHALL be derived only from `CF-Connecting-IP`, never from `X-Forwarded-For` or
   another client-set header.
3. IF `LINK_HMAC_KEY` is missing, THEN a route that needs a client key SHALL answer 503 and SHALL
   NOT compute a key with an empty secret.
4. `scripts/smoke-limits.mjs` SHALL check the session limit against `wrangler dev` only, AND SHALL
   refuse a non-local base URL, so that the owner's daily sessions on production are never spent.

### Requirement 5: Request size limits

**User Story:** As the owner, I want oversized requests refused cheaply, so that they cannot use
the 10 ms CPU budget.

#### Acceptance Criteria

1. EVERY route with a body SHALL have a byte limit in its policy (analyze 16 KB, sessions,
   stations and pairing 2 KB, Graveyard 8 KB, Telegram webhook 64 KB), AND a larger body, by
   `Content-Length` or while streaming, SHALL get 413 before any parse, D1 call or model call (P58).
2. A route with no body SHALL answer 413 to a non-empty body.
3. Room WebSocket messages over 4 KB SHALL be dropped and counted, never parsed (D26).

### Requirement 6: zod at every boundary

**User Story:** As the architect, I want every input parsed, so that a bad value fails at the edge.

#### Acceptance Criteria

1. THE design's boundary inventory SHALL list every request body, query, path parameter, header,
   WebSocket message, Durable Object call, D1 row read, provider and Telegram response, Worker
   `env`, browser storage read, fetch response and URL fragment, with the schema that parses it.
2. `pnpm check-boundaries` SHALL flag any `JSON.parse`, `.json()`, `req.query`, `req.param`,
   `req.header`, `getItem`, or message `data` read in `apps/*/src` whose value does not reach a
   `.parse` or `.safeParse` in the same function, unless listed with a reason in
   `scripts/boundaries-allow.json`; CI SHALL run it.
3. THE Worker SHALL parse `env` with `EnvSchema` once per isolate, AND routes needing a missing
   secret SHALL answer 503 with a calm sentence and log the field name only.

### Requirement 7: Error envelope and logs without content

**User Story:** As a frightened user, I want calm errors and nothing I or the caller said in
Cloudflare's logs.

#### Acceptance Criteria

1. EVERY non-2xx API response SHALL be `{ ok: false, error }` with `error` taken from the
   `api.error.*` English strings in `packages/engine/locales/en.json`, at most 200 characters (P56).
2. NO API response SHALL contain a content marker from the request, a stack trace, an exception
   message or a secret (P56).
3. An unknown `/api/*` path SHALL get the 404 envelope, never the web app's HTML.
4. ALL Worker logging SHALL go through `log(event)` in `apps/worker/src/log.ts`, which accepts only
   the fields in `LogEventSchema` (event name, route, kind, status, provider, model, latency,
   outcome, count), AND a check SHALL fail on any other `console.*` call in `apps/worker/src`.
5. FOR any request with content markers in body, query, headers or WebSocket messages, no log line
   SHALL contain a marker (P59).
6. THE unhandled-error handler SHALL log the error name and route pattern only, never
   `error.message`, because parser messages can quote input.
7. THE owner SHALL inspect one Workers invocation log entry, AND IF it shows `Authorization` or
   `Sec-WebSocket-Protocol` values, THEN `observability.logs.invocation_logs` SHALL be set to false.

### Requirement 8: D1 migrations and deploy

**User Story:** As the owner, I want one safe path to production.

#### Acceptance Criteria

1. BEFORE remote migrations, THE owner SHALL record a D1 Time Travel bookmark, AND after them
   `wrangler d1 migrations list keen --remote` SHALL show none pending; both go in docs/KIRO_LOG.md.
2. `pnpm deploy` SHALL run `scripts/predeploy.mjs` first, which SHALL refuse WHEN the tree is dirty,
   the branch is not `main`, `HEAD` is not pushed, `check-locales` fails, a required secret name is
   missing from `wrangler secret list` (names only), or a migration is pending.
3. AFTER `wrangler deploy`, `pnpm deploy` SHALL run the monitor script against production.
4. ONLY the owner SHALL run `pnpm deploy` and remote migrations; agents stay denied.

### Requirement 9: Daily monitor without secrets

**User Story:** As the owner, I want to know each day that the judge path still works.

#### Acceptance Criteria

1. `.github/workflows/monitor.yml` SHALL run daily and on demand with `permissions: contents:
   read` and no repository secret.
2. `scripts/monitor.mjs` SHALL check: `/api/health` against `HealthResponseSchema`; `/` returns
   HTML with the CSP of `_headers`; a demo session from `POST /api/sessions`; and one Replay smoke
   of at most 3 `/api/analyze` calls with that session's token, each answer accepted by
   `AnalyzeResponseSchema`.
3. THE script SHALL never print tokens or links, SHALL mask them with `::add-mask::`, AND SHALL
   write statuses, providers and latencies to the job summary.
4. A failed check SHALL fail the job; a degraded answer SHALL pass and be reported as degraded.
5. ITS window SHALL be synthetic text from a committed fixture, not corpus text.

### Requirement 10: Fresh clone and audits

**User Story:** As a judge and as the owner, I want the README setup to work from a clean clone and
independent reviews on file before submission.

#### Acceptance Criteria

1. `scripts/fresh-clone.mjs` SHALL clone the repository into a new temporary folder, run
   `pnpm install --frozen-lockfile`, `pnpm test` and `pnpm build` with no `.dev.vars` and no
   Keychain access, and write `.kiro/reports/fresh-clone-<date>.md`.
2. `.github/workflows/fresh-clone.yml` SHALL do the same from the public GitHub URL, weekly and on
   demand, without credentials.
3. THE privacy-auditor SHALL write `.kiro/reports/privacy-audit-<date>.md`.
4. A project `security-reviewer` agent SHALL exist, read-only except `.kiro/reports/**`, AND SHALL
   write `.kiro/reports/security-review-<date>.md` covering this spec's requirements.
5. THE release-auditor SHALL run the release-audit steering checklist at least 24 hours and again
   3 hours before the deadline, writing `.kiro/reports/release-audit-<date>.md`.
6. EVERY Critical or High finding SHALL be fixed or accepted in docs/DECISIONS.md before the
   `kiroween-submission` tag.

### Requirement 11: /lab telemetry panel

**User Story:** As a judge, I want to see real provider numbers, so that the fallback claims are
checkable.

#### Acceptance Criteria

1. `/lab` SHALL show one panel from `GET /api/lab`, parsed with `LabResponseSchema`: per provider
   the calls, ok share, retries, outcome counts and p50 and p95 latency, plus degraded and total
   responses over the last 24 hours.
2. THE panel SHALL say the numbers include Replay and the daily monitor, and SHALL explain the
   fallback order in plain words from i18n keys.
3. THE panel SHALL load once and on a Refresh button, never poll, AND SHALL show a calm message on
   429, failure or an empty window.
4. Missing values SHALL show as a dash, AND no rendered text SHALL read "NaN", "undefined" or
   "Infinity" (P60).
5. THE panel SHALL meet calm-accessibility (table with caption and header scopes, both modes).

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, D5, D8, D15, D23 to D27, the ai-signal-layer,
guardian-switchboard, replay-graveyard and seance-view specs, `apps/worker/src` and
`wrangler.jsonc`. Fixed in place:

1. **The Worker cannot set headers on static files (1.1).** `run_worker_first` covers only
   `/api/*` and `/ws/*`, so HTML is served without the Worker. `_headers` is the only way.
   Running the Worker first for every asset would spend the 100,000 requests a day.
2. **Calm-mode boot needs an inline script (1.4).** calm-accessibility sets mode before paint, so
   the CSP allows exactly that script's hash.
3. **Leak in today's error handler (7.6).** `apps/worker/src/app.ts:33` logs `error.message`; V8's
   `JSON.parse` messages quote the input.
4. **Empty HMAC key (4.3).** `apps/worker/src/routes/lab.ts:15` falls back to `""` when
   `LINK_HMAC_KEY` is missing, which turns client keys into an unkeyed hash of the IP.
5. **The limit smoke test could block the demo (4.4).** 21 sessions from the owner's IP would use
   that IP's whole day. It runs locally only; the monitor uses 1 session a day.
6. **"Monitor needs no secret" (9).** A demo session needs no credential, so the monitor creates
   one like Replay does.
7. **Workers Logs may record headers (7.7).** Tokens travel in `Sec-WebSocket-Protocol` and
   `Authorization` (D15). Unverified, so the owner checks one entry.

Checked and left as is: no CSRF tokens (no cookies; Bearer tokens are not sent automatically);
`/api/health` stays exempt from limits (ai-signal-layer); the monitor's calls are real and appear
in `/lab` (11.2).

Open questions for the owner:

1. Name the project agent `security-reviewer`, which shadows the global agent of the same name in
   `~/.kiro/agents`, or `keen-security-reviewer`?
2. Which model for it: `claude-opus-5.5` (this design) or `claude-sonnet-5.5`?
3. Run the monitor at 02:23 UTC (07:53 IST), before the Indian day starts?
4. Should `/lab` link from the README judge path, or stay a footer link?
