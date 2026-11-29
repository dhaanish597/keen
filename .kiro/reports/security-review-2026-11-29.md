# Security review, 29 Nov 2026

**How this was produced.** The builder agent read the code and ran read-only commands following
`.kiro/agents/prompts/keen-security-reviewer.md` (ops-hardening task 7.2). The `keen-security-reviewer`
agent was not run headless; the owner may still run it (`kiro-cli chat --no-interactive --agent-engine v3
--trust-workspace --agent keen-security-reviewer`). Commit audited: `88ec931` plus the working tree of
29 Nov 2026.

**Result.** No Critical or High finding in the code. Three Medium items, nine Low or Info items. The
Medium items are a deploy that has not happened yet, an unmeasured abuse path against the free AI quota,
and a CSP behaviour that needs a WebKit run.

## Requirement coverage (ops-hardening)

| Req | Status | Evidence |
|---|---|---|
| 1.1, 1.2, 1.3 `_headers` and CSP | Met in the build; not yet live | `apps/web/public/_headers`; `pnpm check-csp` passes on `apps/web/dist`; `wrangler dev` served all headers on `/` (local run, 29 Nov). Live site at 09:29 UTC still had none (`curl -sI https://keen.keen-operator.workers.dev/`): see S1. |
| 1.4 `check-csp` | Met | 25 fixture tests in `scripts/test/check-csp.test.mjs`; CI runs it after `pnpm build`. The calm boot script does not exist yet; the checker passes with zero inline scripts and names the hash to add when one appears. |
| 1.5 No CSP violation in Chromium and WebKit | Not verified | No Playwright config exists yet. `tests/e2e/support/csp.ts` is ready. See S3. |
| 1.6, 1.7 API headers, no CORS | Met | `apps/worker/src/policy/headers.ts`; property P56 (250 runs); local `wrangler dev` showed the set on `/api/health`. |
| 2.1–2.3 Origin rule | Met | `policy/origin.ts`, properties P57 (300 + 120 runs); webhook exempt; WebSocket needs a matching Origin. |
| 3.1–3.3 Route policy | Met, with a documented exemption list | `policy/routes.ts`; registry test both ways. Seven routes are exempt from named limits because they check an HMAC credential or secret before any counter, D1 or room call (R3.2 says only `GET /api/health`; see S9). |
| 4.1 Every limit holds | Met | `test/limits/matrix.test.ts`: each of the named limits admits N and refuses N+1 through the real routes. Two differences from the spec text: analyze's 429 uses its own calm sentence `api.error.busy`, and the 41st model call in a session returns a degraded 200, not 429 (ai-signal-layer R6). |
| 4.2 Client key from `CF-Connecting-IP` only | Met | Matrix test sends 20 sessions with changing `X-Forwarded-For`, `X-Real-IP`, `Forwarded`, `True-Client-IP`; the 21st is refused. |
| 4.3 No empty key | Met | `LINK_HMAC_KEY ?? ""` removed from `routes/lab.ts`; the middleware answers 503 first; `clientKey` also throws on an empty key. |
| 4.4 Smoke is local only | Met | `scripts/lib/smoke-limits.mjs` refuses non-local bases (13 refusal cases); run once against `wrangler dev`: 20 admitted, 21st 429. |
| 5.1, 5.2 Body limits | Met, one deviation | Declared lengths over the limit get 413 before any handler. A chunked body is counted while the handler reads it, so an auth failure still comes first (S7). Property P58. |
| 5.3 WebSocket 4 KB cap | Met | `room/roles.ts` checks bytes before `JSON.parse`; `test/policy/ws-cap.test.ts`. |
| 6.1, 6.2 zod at every boundary | Met with 40 reasoned allowances | `pnpm check-boundaries`; each entry in `scripts/boundaries-allow.json` has a reason, 16 are pending `console` moves (S8). |
| 6.3 `EnvSchema` | Met | `src/env.ts`; 503 `api.error.not_ready`; field name only is logged. |
| 7.1–7.3 Envelope | Met | The middleware replaces any error body that is not an approved sentence (it caught `"Unauthorized"` in `routes/telegram.ts:64` and the plain-text 426 in `routes/ws.ts:44`). P56. |
| 7.4–7.6 Logs | Met for the lane's files; partial overall | `log.ts` closed schema; `unhandled` logs route pattern and error name. P59 fails if `error.message` is logged again (mutation-checked). 16 legacy calls remain (S8). |
| 7.7 Invocation logs | Open (owner) | See privacy audit P1. |
| 8.1–8.4 Deploy path | Gate built; first run is the owner's | `scripts/predeploy.mjs` (13 tests); `pnpm deploy` now runs predeploy, build, `check-csp`, deploy, monitor. `check-dist-pending` is not in the chain because it does not exist yet. |
| 9.1–9.5 Monitor | Met | `.github/workflows/monitor.yml` (no secret, `contents: read`); 22 tests; run by hand against production on 29 Nov: health, session and three analyze calls passed through Groq; the page step failed only because production has no CSP yet. |

## Findings

| # | Severity | Finding | Where | Fix |
|---|---|---|---|---|
| S1 | Medium (process) | The live Worker and site are not yet hardened. `curl -sI` on `/` and `/api/health` at 09:29 UTC showed no CSP, no `X-Content-Type-Options`, no HSTS. Closes when the owner runs `pnpm deploy`. | deployment | Owner: `pnpm deploy`, then `curl -sI` both URLs and `pnpm monitor`. |
| S2 | Medium | The free AI quota can be drained from a few addresses. One address can open 20 demo sessions a day with no credential and make up to 600 analyze calls (`analyzePerIpDay`), each a model call until a session's 40 are used. Groq's free tier allows 1,000 requests a day (ops-hardening design), so two addresses at 600 calls each pass it. The product degrades to the word list, so nothing breaks or costs money, but a judge could see "degraded". | `apps/worker/src/limits/policy.ts:6-8`, `ai/analyze-service.ts` | Add one global daily model-call counter (for example 800) checked beside `modelCallCheck`; over it, answer degraded. Needs a change in `analyze-service.ts` (not this lane). Alternatively record it in DECISIONS as accepted. |
| S3 | Medium (unverified) | `connect-src 'self'` must cover the séance WebSocket (`wss://` same host). Chromium does; WebKit's behaviour before Safari 15.4 does not. Not yet run. | `apps/web/public/_headers` | Run the Playwright sweep with `watchCsp` in Chromium and WebKit (task 1.2). Do not add another origin to the CSP; test first. |
| S4 | Low | Station credentials and guardian keys have no expiry or rotation, and sit in `localStorage`. Revoking is deleting the D1 row (D25). The CSP (no inline script, `script-src 'self'`) is the main defence against theft. | `signing/credentials.ts`, web stores | Accept and record, or add an expiry and a refresh route. |
| S5 | Low | A station token still authorises `/api/analyze` after the session ends, until its expiry (at most 60 minutes). By design (D15: MAC and expiry only). Bounded by the limits. | `ai/analyze-input.ts:24` | Accept. |
| S6 | Low | Two path parameters reach SQL without a schema: `:gid` (`routes/stations.ts:59`) and `:id` (`routes/graveyard.ts:72`). They are bound parameters, so there is no injection, and an unknown value matches no row. | those lines | Parse with `IdSchema` and `TombstoneIdSchema` for a 400 instead of a 404. |
| S7 | Low | Without `Content-Length`, an oversized chunked body gets 401 when the token check comes first, and 413 only when the handler reads it. Real browsers send `Content-Length`. Property P58 states this. | `policy/body-limit.ts` | Accept. |
| S8 | Low | 16 `console.*` calls are still outside `log()` (list in privacy audit P6). | see P6 | Task 3.2 for the owning lanes. |
| S9 | Low | Seven routes have a written exemption from rate limits instead of a limit (`GET /api/stations/me`, `DELETE /api/stations/me`, `DELETE /api/stations/me/guardians/:gid`, `GET /api/guardian/live`, `DELETE /api/guardian/me`, `GET /ws/sessions/:id`, `POST /api/telegram/webhook`). Each verifies an HMAC credential or secret before any counter or D1 call. An unauthenticated flood costs CPU only. | `policy/routes.ts` | Accept; the registry test fails if another route is exempted without editing its list. |
| S10 | Low | Two direct dependencies use caret ranges: `@types/node` (root) and `@testing-library/dom` (web). Lockfile is committed. | `package.json:36`, `apps/web/package.json:25` | Pin exact versions. |
| S11 | Low | `pnpm audit` finds 23 advisories (9 high), all in the dev toolchain: wrangler, miniflare, undici, sharp, the Workers test pool's copy of zod, workbox glob. `pnpm audit --prod` reports none. None is in the deployed Worker bundle. | lockfile | Bump wrangler and the pool when a release older than 24 hours exists. |
| S12 | Low | GitHub Actions are pinned by major tag (`@v7`), not commit SHA. Workflows have `contents: read` and no secrets. | `.github/workflows/*.yml` | Pin to SHAs if supply-chain risk matters before submission. |
| S13 | Info | `PairPage` opens a server-supplied URL in a new tab (`window.open`, `switchboard/pair/PairPage.tsx:15`); the schema accepts any URL scheme. The server is trusted, but a check for `https://t.me/` costs one line. | that line | Allow only `https://t.me/`. |
| S14 | Info | HSTS is `max-age=31536000` as R1.2 says, without `includeSubDomains` or `preload`. The `workers.dev` domain is not the owner's to preload. | `_headers` | None. |

## Checked and sound

- **Tokens.** `signing/hmac.ts`: comparison through `crypto.subtle.verify`; `constantTimeEqual` MACs both strings under a fresh random key. `signing/tokens.ts`: the MAC covers session, room, role, gid and expiry with a kind prefix, tokens must be in canonical form, length is capped. `credentials.ts` and `pairing-code.ts` use their own message prefixes, so one kind cannot pass as another.
- **Transport.** Tokens are read from `Authorization` or `Sec-WebSocket-Protocol` only; the guardian token travels in a URL fragment.
- **Webhook.** `routes/telegram.ts:61-64`: constant-time compare, fail-closed when the secret is unset, body capped, update parsed with zod; a callback must come from the chat recorded for that guardian (`onHangup`).
- **WebSocket.** Origin 403, then token 401, then 410; client-sent `x-keen-*` headers are deleted before the Worker sets its own (`routes/ws.ts:36-37`).
- **SSRF.** The Worker fetches only `GROQ_URL` and `https://api.telegram.org/bot<token>/<method>`; no request value reaches a URL (`rg "fetch\("` in `apps/worker/src`).
- **Injection.** D1 statements use `?n` placeholders; splices are constant column lists.
- **XSS.** No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `document.write` in `apps/web/src`; external links use `rel="noopener noreferrer"`.
- **Secrets.** `pnpm secret-scan` clean; `.dev.vars` ignored; `VITE_*` holds no secret; every required secret is checked by `EnvSchema`.
- **Durable Object.** `deleteAll()` at the end and on the alarm, retried in 60 s on failure.

## Fixes made in this change

None were needed for a Critical or High finding. The log leak (`app.ts:33`) and the empty HMAC key
(`routes/lab.ts:15`) that the architect found are fixed and covered by P59 and `policy/env.test.ts`.
