# Tasks: Guardian switchboard

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [guardian-switchboard]`, where scope is `worker`,
`engine`, `web`, `scripts`, `e2e` or `docs`. Run `pnpm typecheck`, `pnpm test` and
`pnpm check-size` before each commit. Test fixtures use obviously fake tokens and secrets that do
not match the secret-guard patterns.

Depends on: redaction-privacy (`redact`), scam-engine (`step`, `VerdictSchema`, `SignalType`,
`LangSchema`, `SessionIdSchema`), and ai-signal-layer tasks 4.3 and 4.4 (`sqlite-d1` adapter,
`CounterStore`, `clientKey`, migrations 0001 and 0002). ai-signal-layer task 4.6 depends on task
2.2 here. Task 6.2 needs the live-station speech module.

**Order for the demo (blunt):** tasks 1–4, 5.4, 5.5, 6.1, 6.2 and 8.1 are on the judge path.
Station routes and Telegram (5.1, 5.2, 7, 9) are Musts but can land after the demo guardian works.
Séance-browser pairing (5.3, 6.3) is the first thing to cut if time runs out; Telegram covers
closed pages.

- [x] 1. Foundations
  - [x] 1.1 Catalogue and decisions
    - Add P28 ("An unpaired guardian never receives a taar") to `.kiro/steering/pbt-honesty.md`
      (owner approves the steering change); record the design decisions in docs/DECISIONS.md
    - Done: P28 was already in the catalogue (cba271d); decisions are D23 to D27 in docs/DECISIONS.md
    - Files: `.kiro/steering/pbt-honesty.md`, `docs/DECISIONS.md`. Commit scope `docs`
    - _Requirements: 6.4, 12.1, 3.4, 11.1_
  - [x] 1.2 Shared schemas and nickname parsing
    - Test first: `parseNickname` accepts "Amma", "अम्मा", "அம்மா", trims and NFC-normalises,
      rejects 25 code points, URLs, `@`, a six-digit run; each message type parses;
      `RoomVerdictSchema` accepts `pick` of a real engine verdict and rejects evidence fields
    - Files: `packages/engine/src/{switchboard-api,room-messages,nickname}.ts`,
      `packages/engine/test/switchboard/{nickname,room-messages}.test.ts`
    - Note: engine files are owned by the engine lane; coordinate before editing `src/index.ts`
    - _Requirements: 1.2, 7.1, 7.3, 9.1, 9.2, 9.5_
  - [x] 1.3 Shared locale keys
    - Add `stage.<1..5>.plain`, `taar.telegram.{text,keen,join,hangup,paired,used,expired,full,
      help,unpaired,hangup_sent,station_offline}` and `api.error.*` in English; Hindi and Tamil
      drafts stay pending until the owner reviews them; P21 parity passes
    - Files: `packages/engine/locales/{en,hi,ta}.json`, `packages/engine/test/locales.test.ts`
    - _Requirements: 1.2, 4.1, 4.3, 6.5, 11.2, 11.3_

- [x] 2. Signing
  - [x] 2.1 HMAC helpers, constant-time compare and IDs
    - Done: in `apps/worker/src/signing/` and `apps/worker/test/switchboard/signing/` (D27); same for 2.2 and 2.3
    - Test first: equal and unequal strings of equal and different length; IDs match `[A-Za-z0-9_-]`
    - Files: `apps/worker/src/auth/{hmac,ids}.ts`, `apps/worker/test/auth/hmac.test.ts`
    - _Requirements: 2.1, 12.1_
  - [x] 2.2 Session tokens
    - Test first: round trip for live and demo, `roomName`, role and gid bound, every
      single-character change rejected, P18 for `now ≥ exp`, other kinds' MACs never verify
    - Files: `apps/worker/src/auth/tokens.ts`, `apps/worker/test/auth/tokens.prop.test.ts`
    - _Requirements: 2.1, 2.2, 2.3_
  - [x] 2.3 Station credentials, guardian keys and pairing codes
    - Test first: round trips, tamper, cross-kind rejection, code ≤ 64 chars from
      `[A-Za-z0-9_-]`, 30-minute expiry
    - Files: `apps/worker/src/auth/{credentials,pairing-code}.ts`,
      `apps/worker/test/auth/{credentials,pairing-code}.test.ts`
    - _Requirements: 2.1, 2.2, 2.3, 3.2_

- [x] 3. D1 pairing store
  - [x] 3.1 Migration `0003_stations.sql`
    - Test first on the sqlite adapter: migrations 0001–0003 apply in order; exact column sets;
      CHECK rejects a `telegram` row without chat ID; UNIQUE (station, chat)
    - Files: `apps/worker/migrations/0003_stations.sql`, `apps/worker/test/migrations.test.ts`
    - _Requirements: 18.1_
  - [x] 3.2 `StationRepo`
    - Test first: create, list, delete guardian, `/stop` delete by chat, station delete removes
      guardians and codes, expired-code cleanup; property P26 with generated interleavings of
      redemptions, deletes and expiries
    - Files: `apps/worker/src/stations/repo.ts`, `apps/worker/test/stations/repo.prop.test.ts`
    - _Requirements: 3.4, 3.5, 4.2, 6.1, 6.2, 18.2, 18.4_

- [x] 4. Room reducer (pure)
  - [x] 4.1 State, roles and messages
    - Test first: role table, utterance re-redacted, transcript capped at 50, snapshot per role,
      presence on connect, disconnect, add and remove, second station closed with 4001, invalid
      and rate limits close with 1008
    - Files: `apps/worker/src/room/{state,roles,core}.ts`, `apps/worker/test/room/core.test.ts`
    - _Requirements: 8.4, 8.5, 9.1, 9.3, 9.4, 9.5_
  - [x] 4.2 Alert gate
    - Test first: leading, suppressed and trailing alerts, one unconfirmed resend per stage,
      unreachable guardians skipped, late join and mid-call pairing treated as a crossing;
      property P17 with generated histories including reloads and guardian changes
    - Files: `apps/worker/src/room/alerts.ts`, `apps/worker/test/room/alerts.prop.test.ts`
    - _Requirements: 10.1–10.6_
  - [x] 4.3 `guardian_notified`, Hang up now and `live_for`
    - Test first: notified once on Telegram ok or matching ack, never on pairing, connect,
      failed send or stale ack; one `hangup_request` per guardian per 10 s; chat mismatch ignored;
      `live_for` answers only for guardians in the room
    - Files: `apps/worker/src/room/core.ts`, `apps/worker/test/room/notified.test.ts`
    - _Requirements: 5.3, 12.3, 12.4, 13.1, 13.2, 14.1, 14.2_
  - [x] 4.4 End, replace, expiry and unpair
    - Test first: `end_session`, replacing `init` and alarm emit `session_ended` with the right
      reason, close all, `delete_all`; P18 on the reducer; properties P28 and P27 (marker never
      in `alert` messages or `telegram_taar` effects)
    - Files: `apps/worker/src/room/core.ts`, `apps/worker/test/room/{end,unpair,taar-privacy}.prop.test.ts`
    - _Requirements: 2.4, 6.3, 6.4, 7.2, 11.1, 15.1, 15.2_

- [x] 5. Routes
  - [x] 5.1 Station routes
    - Test first: `POST /api/stations` (schema, nickname 400, 429 at 10/day), `GET /api/stations/me`
      (no chat IDs), 401 for tampered credential and for a deleted row, `DELETE` guardian and station
    - Files: `apps/worker/src/routes/stations.ts`, `apps/worker/src/stations/service.ts`,
      `apps/worker/test/routes/stations.test.ts`
    - _Requirements: 1.1–1.5, 6.1, 6.2, 6.3_
  - [x] 5.2 Pairing-code route
    - Test first: response schema, `pairUrl` uses a fragment, 10 per station per day
    - Files: `apps/worker/src/routes/stations.ts`, `apps/worker/test/routes/pairing-codes.test.ts`
    - _Requirements: 3.1, 3.2, 3.3_
  - [x] 5.3 `POST /api/pair`, `GET /api/guardian/live`, `DELETE /api/guardian/me`
    - Test first: redeem results, 429 at 20/hour, live and not-live answers, unpaired key → 401
    - Files: `apps/worker/src/routes/{pair,guardian}.ts`, `apps/worker/test/routes/pair.test.ts`
    - _Requirements: 5.2, 5.3, 5.4, 6.1_
  - [x] 5.4 `POST /api/sessions`
    - Test first: live needs a credential and loads guardians; demo needs none and returns a
      fragment-only demo link; `expiresAt` + 60 min; 415, 400, 401, 429 at 20/day
    - Files: `apps/worker/src/routes/sessions.ts`, `apps/worker/test/routes/sessions.test.ts`
    - _Requirements: 7.1–7.6, 16.2_
  - [x] 5.5 WebSocket upgrade route
    - Test first: Origin rules, subprotocol token, routing by `roomName`, role mismatch 401,
      ended 410, `keen.v1` echoed
    - Files: `apps/worker/src/routes/ws.ts`, `apps/worker/test/routes/ws.test.ts`
    - _Requirements: 8.1, 8.2, 8.3_

- [x] 6. Durable Object and web client
  - [x] 6.1 Storage, effects and the `SessionRoom` class
    - Done: the Durable Object tests are `apps/worker/test/switchboard/do/session-room.test.ts`, run by `pnpm --filter @keen/worker run test:do` (also part of `test`); `apps/worker/vitest.config.ts` keeps them out of the plain run
    - Test first with fake ports: socket effects before Telegram, results fed back,
      `deleteAlarm` before `deleteAll`. Then add `@cloudflare/vitest-pool-workers@0.23.0`
      (`pnpm --filter @keen/worker add -D @cloudflare/vitest-pool-workers@0.23.0`; it saves
      writing a hibernation fake) and test the class: accept, ping auto-response, alarm wipes
      storage, replace closes old sockets
    - Files: `apps/worker/src/room/{storage,effects}.ts`, `apps/worker/src/session-room.ts`,
      `apps/worker/test/room/effects.test.ts`, `apps/worker/test/do/session-room.test.ts`,
      `apps/worker/test/do/vitest.config.ts`
    - _Requirements: 8.1, 10.4, 10.6, 15.1_
  - [x] 6.2 Switchboard client and cut-in line choice
    - Test first with a fake WebSocket and fake timers: subprotocol token, reconnect backoff
      (1, 2, 4, 8, max 15 s), schema parsing, `notified` state, `hangup_request` event; notified
      before speech → `cutin.alerted`, none within 3 s → `cutin.listening`, nobody reachable → no wait
    - Files: `apps/web/src/switchboard/{client,cut-in-line}.ts`, `apps/web/src/switchboard/*.test.ts`
    - _Requirements: 13.3, 14.3_
  - [x] 6.3 Credential stores and the `/pair` page
    - Done: `PairPage` is `apps/web/src/switchboard/pair/PairPage.tsx` (not wired into App.tsx or `routes.ts`); axe is not run in jsdom because `axe-core` is not a web dependency, so add `/pair` to the Playwright axe pass (8.1)
    - Test first: stores parse with zod and never share keys between roles; `/pair` reads the
      fragment, sends nothing until a choice, opens Telegram with the same code, stores the key and
      clears the fragment; axe clean
    - Files: `apps/web/src/switchboard/{station-store,guardian-store}.ts`,
      `apps/web/src/pair/PairPage.tsx`, `apps/web/src/pair/PairPage.test.tsx`
    - _Requirements: 5.1, 5.2, 16.2_

- [x] 7. Telegram
  - [x] 7.1 Taar renderer and strings
    - Test first: en example text with nickname, uppercase only for `en`, keen variant at stage 5,
      hi/ta and English fallback, two buttons, callback data within 64 bytes, no `parse_mode`
    - Files: `apps/worker/src/telegram/taar.ts`, `apps/worker/src/i18n/strings.ts`,
      `apps/worker/test/telegram/taar.test.ts`
    - _Requirements: 11.1–11.4_
  - [x] 7.2 API client
    - Test first: 2.5 s abort, `ok: false` on 4xx/5xx/abort/throw, logs hold method and status only
    - Files: `apps/worker/src/telegram/client.ts`, `apps/worker/test/telegram/client.test.ts`
    - _Requirements: 10.6, 18.3_
  - [x] 7.3 Update schema and classifier
    - Test first: `/start <code>`, `/start@KeenOperatorBot <code>`, bare `/start`, `/stop`,
      callback, edited messages and junk → `ignore`
    - Files: `apps/worker/src/telegram/update.ts`, `apps/worker/test/telegram/update.test.ts`
    - _Requirements: 12.2_
  - [x] 7.4 Webhook route
    - Test first: property P25; pairing replies (paired, already paired, used, expired, full);
      `/stop` deletes and removes from a live room; callback routed by guardian row; invalid update
      → 200; no update body or chat ID in logs
    - Files: `apps/worker/src/routes/telegram.ts`, `apps/worker/test/routes/telegram.prop.test.ts`
    - _Requirements: 4.1–4.4, 6.1, 6.5, 12.1–12.4, 18.3_

- [ ] 8. Scripts and end to end
  - [x] 8.1 Demo guardian in a second tab (Playwright + axe)
    - Demo session, demo link in a second tab, verdict and alert arrive, guardian acks, station
      gets `guardian_notified`, Hang up now reaches the station, `end_session` closes both
    - Files: `tests/e2e/guardian-demo.spec.ts` (named so the lane's `guardian*` pattern matches),
      `tests/e2e/support/{guardian,worker}.ts`. The station is the real station page with a fake
      recogniser, the room is the local Worker, and `/api/analyze` is answered by the test (no model)
    - _Requirements: 8.1, 13.1, 14.1, 16.1_
  - [x] 8.2 Webhook registration script
    - Test first with injected `fetch`, `readSecret` and output; add `"telegram:webhook"` to root
      `package.json`
    - Files: `scripts/telegram-webhook.mjs`, `scripts/lib/telegram-webhook.mjs`,
      `scripts/test/telegram-webhook.test.mjs` (root script tests run there), `package.json`.
      Done: `--info` reads getWebhookInfo only; run once for real on 29 Nov 2026 (url set, 0 pending)
    - _Requirements: 17.1, 17.2_
  - [ ] 8.3 Daily cleanup
    - Extend ai-signal-layer's cron handler to call `deleteExpiredCodes`
    - Files: `apps/worker/src/limits/cleanup.ts`, `apps/worker/test/limits/cleanup.test.ts`
    - _Requirements: 18.4_

- [ ] 9. Live Telegram check (owner)
  - Owner runs `pnpm --filter @keen/worker run db:migrate:remote`, `pnpm telegram:webhook` and
    `pnpm deploy`; pairs a chat from a real station, receives a taar, presses both buttons, sends
    `/stop`; result logged without chat IDs in docs/KIRO_LOG.md
  - _Requirements: 4.1, 6.1, 11.3, 12.3_

- [ ] 10. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm secret-scan`, `pnpm build` pass;
    coverage ≥ 80% for `apps/worker/src/{auth,stations,room,telegram,routes}` and the web switchboard.
