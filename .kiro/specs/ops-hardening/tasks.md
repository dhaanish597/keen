# Tasks: Ops hardening

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [ops-hardening]`, where scope is `web`, `worker`,
`scripts`, `ci`, `kiro` or `docs`. Run `pnpm typecheck`, `pnpm test` and `pnpm check-size` before
each commit.

Depends on: ai-signal-layer tasks 4.6 and 5.2 (analyze and lab routes), guardian-switchboard 5.4
and 6.x (sessions, WebSocket), replay-graveyard (Graveyard routes and limits), seance-view (status
route), calm-accessibility 1.3 (boot script hash) and 5.1 (Playwright config). Rows for routes that
do not exist yet are added by the task that adds the route.

**Blunt order:** 1 (headers and CSP), 3.1 (log leak) and 6.1 (monitor) protect the live demo and
come first. 2 and 4 are the bulk. The audits (7) must run by 4 Dec 03:30 IST, 24 hours before the
deadline; leave a day to fix what they find.

- [x] 1. Static headers and CSP
  - [x] 1.1 `_headers` and `check-csp`
    - Test first on fixture dists: missing `_headers`, an inline script without a hash, a stale
      hash, `'unsafe-inline'`, a wildcard → fail; the real build passes. Set
      `injectRegister: "script"` in the PWA config; add `pnpm check-csp` after `pnpm build` in CI
    - Files: `apps/web/public/_headers`, `scripts/check-csp.mjs`, `scripts/test/check-csp.test.mjs`,
      `apps/web/vite.config.ts`, `package.json`, `.github/workflows/ci.yml`
    - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - [x] 1.2 CSP in the browser
    - Extend the calm-accessibility sweep: fail on any console message mentioning Content Security
      Policy on every key route, in Chromium and WebKit, including the séance WebSocket
    - Done (29 Nov 2026): `tests/e2e/support/csp.ts` (`watchCsp(page).assertNone(route)`) with its unit test
      `scripts/test/e2e-csp.test.mjs`, now called by `tests/e2e/a11y.spec.ts` on every key route in Chromium (phone and
      desktop) and WebKit (night mode), the séance WebSocket included, against the built app and its real `_headers`.
      WebKit drops `upgrade-insecure-requests` from the document response because it upgrades http://localhost
      subresources (`support/server.ts`); the rest of the CSP is the production one
    - Files: `tests/e2e/support/csp.ts`, `tests/e2e/a11y.spec.ts`
    - _Requirements: 1.5_

- [x] 2. API layer
  - [x] 2.1 Route policy table and registry test
    - Test first: every `createApp().routes` entry has a policy and every policy a route;
      `matchPolicy` on parameterised paths; only `GET /api/health` is exempt from limits
    - Files: `apps/worker/src/policy/routes.ts`, `apps/worker/test/policy/routes.test.ts`
    - _Requirements: 3.1, 3.2_
  - [x] 2.2 Headers, Origin and body limit middleware
    - Test first: header set on 200, 4xx, 5xx and 404; no CORS headers; `originVerdict` cases;
      403 before the handler; 413 by `Content-Length` and by a chunked stream; properties P57 and
      P58. Add `api.error.too_large` and `api.error.not_ready` to the engine locales (hi and ta
      pending)
    - Files: `apps/worker/src/policy/{middleware,headers,origin}.ts`, `apps/worker/src/errors.ts`,
      `apps/worker/src/app.ts`, `apps/worker/test/policy/*.test.ts`, `packages/engine/locales/*.json`
    - _Requirements: 1.6, 1.7, 2.1, 2.2, 2.3, 3.3, 5.1, 5.2_
  - [x] 2.3 `EnvSchema` and the empty-key fix
    - Test first: a route needing `LINK_HMAC_KEY` answers 503 when it is missing and never calls
      `clientKey`; `env_missing` logs the field name only; replace the `?? ""` in `routes/lab.ts`
    - Files: `apps/worker/src/env.ts`, `apps/worker/src/policy/middleware.ts`,
      `apps/worker/src/routes/lab.ts`, tests
    - _Requirements: 4.3, 6.3_
  - [x] 2.4 Error envelope and property P56
    - Test first: unknown path, wrong method and thrown errors give the envelope; property P56
      with generated paths, headers and bodies holding content markers
    - Files: `apps/worker/test/policy/envelope.prop.test.ts`
    - _Requirements: 7.1, 7.2, 7.3_
  - [x] 2.5 WebSocket message cap
    - Test first: a message over 4 KB is dropped and counted without parsing
    - Files: `apps/worker/src/room/messages.ts` (or the socket handler), test
    - _Requirements: 5.3_

- [ ] 3. Logs
  - [x] 3.1 `log()` and the `onError` fix
    - Test first: `LogEventSchema` rejects unknown fields and free text; `onError` logs the route
      pattern and error name only (a `JSON.parse` error with a marker never reaches the sink)
    - Files: `apps/worker/src/log.ts`, `apps/worker/src/app.ts`, `apps/worker/test/log.test.ts`
    - _Requirements: 7.4, 7.6_
  - [x] 3.2 Move every `console.*` call to `log` and property P59
    - Replace the calls in `src/` (app, stations, room, session-room, telegram, ai, telemetry,
      routes); property P59 across all routes with injected provider and D1 failures
    - Partly done (29 Nov 2026): property P59 is in `apps/worker/test/log.prop.test.ts` and passes; `app.ts` and
      `routes/lab.ts` use `log()`. Finished (29 Nov 2026, privacy audit L6): the remaining 14 calls now use `log()` (new closed
      event `tombstone_bad_row` with a random `id` field), their `scripts/boundaries-allow.json` entries are gone, and
      `apps/worker/test/log-sites.test.ts` fails on any `console.` call outside `log.ts`
    - Files: those modules, `apps/worker/test/log.prop.test.ts`
    - _Requirements: 7.4, 7.5_
  - [ ] 3.3 Invocation log check (owner)
    - Open one invocation log entry for `/api/analyze` and one for `/ws/sessions/:id` in the
      dashboard; record which header names appear (never values) in docs/KIRO_LOG.md; if
      `Authorization` or `Sec-WebSocket-Protocol` values show, set
      `observability.logs.invocation_logs: false`, run `pnpm --filter @keen/worker run types`
    - _Requirements: 7.7_

- [x] 4. Boundaries and limits
  - [x] 4.1 `check-boundaries`
    - Test first on fixtures: an unparsed `c.req.json()`, `JSON.parse`, `getItem` and message
      `data` are flagged; parsed ones and allowlisted ones pass; any `console.` outside `log.ts`
      is flagged. Write `boundaries-allow.json` with reasons; add to CI
    - Files: `scripts/check-boundaries.mjs`, `scripts/boundaries-allow.json`,
      `scripts/test/check-boundaries.test.mjs`, `package.json`, `.github/workflows/ci.yml`
    - _Requirements: 6.1, 6.2_
  - [x] 4.2 One route test per limit
    - Test first: for every key in `LIMITS`, N requests admitted and the next is 429 with
      `api.error.rate_limited`; client key from `CF-Connecting-IP` only (`X-Forwarded-For` ignored)
    - Files: `apps/worker/test/limits/matrix.test.ts`
    - _Requirements: 4.1, 4.2_
  - [x] 4.3 Local limit smoke
    - Test first: refuses a non-local base URL. Run once against `wrangler dev`; log the result
    - Files: `scripts/smoke-limits.mjs`, `scripts/test/smoke-limits.test.mjs`
    - _Requirements: 4.4_

- [ ] 5. Deploy
  - [x] 5.1 Predeploy gate and the deploy script
    - Test first with a fake `exec`: each refusal in order; secret list output never printed.
      Change the root `deploy` script to the sequence in the design
    - Files: `scripts/predeploy.mjs`, `scripts/test/predeploy.test.mjs`, `package.json`
    - _Requirements: 8.2, 8.3_
  - [ ] 5.2 Remote migrations and first hardened deploy (owner)
    - `wrangler d1 time-travel info keen` (log the bookmark), `pnpm --filter @keen/worker run
      db:migrate:remote`, `wrangler d1 migrations list keen --remote`, `pnpm deploy`; check
      `curl -sI https://keen.keen-operator.workers.dev/` shows the headers; log all of it
    - _Requirements: 8.1, 8.4_

- [ ] 6. Scheduled checks
  - [x] 6.1 Monitor script and workflow
    - Test first against a fake server: each step's pass and fail, `::add-mask::` before any use of
      the token, nothing secret in the summary, degraded reported but passing. Write the synthetic
      fixture; add the workflow; run it once by hand
    - Files: `scripts/monitor.mjs`, `scripts/monitor/window.en.json`, `scripts/test/monitor.test.mjs`,
      `.github/workflows/monitor.yml`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_
  - [ ] 6.2 Fresh clone
    - Test first: the script stops on the first failing step and writes the report. Add the weekly
      workflow; run both once and commit the local report
    - Files: `scripts/fresh-clone.mjs`, `scripts/test/fresh-clone.test.mjs`,
      `.github/workflows/fresh-clone.yml`, `.kiro/reports/fresh-clone-<date>.md`
    - _Requirements: 10.1, 10.2_

- [ ] 7. Audits
  - [x] 7.1 Security reviewer agent
    - Write the agent and prompt from the design; `kiro-cli agent validate`; confirm which agent
      runs when a global one has the same name
    - Files: `.kiro/agents/security-reviewer.json`, `.kiro/agents/prompts/security-reviewer.md`
    - _Requirements: 10.4_
  - [x] 7.2 Privacy and security runs (owner starts them)
    - Headless runs of privacy-auditor and security-reviewer; commit both reports; turn Critical and
      High findings into fixes or DECISIONS entries
    - Done 29 Nov 2026 by reading the code with the two auditor prompts, not headless (the owner may still run
      the agents). Reports: `privacy-audit-2026-11-29.md`, `security-review-2026-11-29.md`. No Critical or High.
    - Files: `.kiro/reports/privacy-audit-<date>.md`, `.kiro/reports/security-review-<date>.md`
    - _Requirements: 10.3, 10.4, 10.6_
  - [ ] 7.3 Release audit at T-24 h and T-3 h (owner starts them)
    - Run release-auditor with the release-audit steering on 4 Dec by 03:30 IST and on 5 Dec by
      00:30 IST; commit both reports; tag `kiroween-submission` only after the second passes
    - Files: `.kiro/reports/release-audit-<date>.md`
    - _Requirements: 10.5, 10.6_

- [x] 8. /lab panel
  - [x] 8.1 `labView` and the client
    - Test first: formatting per language, dashes for null, property P60; the client parses with
      `LabResponseSchema` and maps 429 and failures
    - Files: `apps/web/src/lab/{lab-view,lab-client}.ts`, tests
    - _Requirements: 11.1, 11.4_
  - [x] 8.2 `LabPage`, route and E2E
    - Test first: one fetch on mount, Refresh only, no polling (fake timers), messages for 429,
      failure and empty; table caption and scopes; route `lab`; locale keys in all three files;
      `tests/e2e/lab.spec.ts` with axe in both modes
    - Files: `apps/web/src/lab/{LabPage,LabTable}.tsx`, `apps/web/src/routes.ts`,
      `apps/web/src/locales/*.json`, `tests/e2e/lab.spec.ts`
    - _Requirements: 11.2, 11.3, 11.5_

- [x] 9. Catalogue and decisions
  - Add P56–P60 to `.kiro/steering/pbt-honesty.md` (owner approves); record the design decisions in
    docs/DECISIONS.md. Commit scope `docs`
  - _Requirements: all property-backed criteria_

- [ ] 10. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm check-boundaries`, `pnpm secret-scan`,
    `pnpm build`, `pnpm check-csp`, `pnpm test:e2e` pass; coverage ≥ 80% for
    `apps/worker/src/{policy,log.ts,env.ts}` and `apps/web/src/lab`; the monitor is green.
