# Tasks: Guardian switchboard

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [guardian-switchboard]`, where scope is `worker`,
`engine`, `web`, `scripts`, `e2e` or `docs`. Run `pnpm typecheck`, `pnpm test` and
`pnpm check-size` before each commit. Test fixtures use obviously fake tokens and secrets that
do not match the secret-guard patterns.

Depends on: redaction-privacy (`redact`), scam-engine (`step`, `SignalType`, `LangSchema`), and
ai-signal-layer task 4.4 (`CounterStore`, `clientKey`). Task 6.2 needs the station's speech
module from the station spec.

- [ ] 1. Foundations
  - [ ] 1.1 Catalogue and decisions
    - Add P25 to P27 to `.kiro/steering/pbt-honesty.md` (owner approves the steering change);
      record the design decisions in docs/DECISIONS.md
    - Files: `.kiro/steering/pbt-honesty.md`, `docs/DECISIONS.md`. Commit scope `docs`
    - _Requirements: 8.1, 7.3, 6.1_
  - [ ] 1.2 Shared session and message schemas
    - Test first: each message type parses; unknown type, oversize text, stage 6 and extra
      `text` on `alert` are rejected
    - Files: `packages/engine/src/{session-api,room-messages}.ts`, `packages/engine/test/room-messages.test.ts`
    - _Requirements: 1.1, 4.1, 4.5_
  - [ ] 1.3 Taar locale keys
    - Add `taar.telegram.{text,join,hangup,paired,used,expired,full,help,hangup_sent,station_offline}`
      in English; Hindi and Tamil drafts stay pending until the owner reviews them. P21 parity
      must pass
    - Files: `packages/engine/locales/{en,hi,ta}.json`, `packages/engine/test/locales.test.ts`
    - _Requirements: 6.2, 6.4_

- [ ] 2. Signing
  - [ ] 2.1 HMAC helpers, constant-time compare and IDs
    - Test first: equal and unequal strings of equal and different length; IDs match `[A-Za-z0-9_-]`
    - Files: `apps/worker/src/auth/{hmac,ids}.ts`, `apps/worker/test/auth/hmac.test.ts`
    - _Requirements: 2.1, 8.1_
  - [ ] 2.2 Tokens
    - Test first: round trip, role and gid bound, every single-character change rejected,
      property P18 for `now ≥ exp`, a pairing-code MAC never verifies as a token
    - Files: `apps/worker/src/auth/tokens.ts`, `apps/worker/test/auth/tokens.test.ts`
    - _Requirements: 2.1, 2.2, 2.4_
  - [ ] 2.3 Pairing codes
    - Test first: ≤ 64 chars from `[A-Za-z0-9_-]`, 15-minute and session-expiry caps, tamper rejected
    - Files: `apps/worker/src/auth/pairing-code.ts`, `apps/worker/test/auth/pairing-code.test.ts`
    - _Requirements: 7.1_

- [ ] 3. Room reducer (pure)
  - [ ] 3.1 State, roles and message handling
    - Test first: role table, utterance re-redacted, transcript capped at 50, snapshot per role,
      presence on connect and disconnect, second station closed with 4001, invalid and rate
      limits close with 1008
    - Files: `apps/worker/src/room/{state,roles,core}.ts`, `apps/worker/test/room/core.test.ts`
    - _Requirements: 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.6_
  - [ ] 3.2 Alert gate
    - Test first: examples for leading, suppressed and trailing alerts, one unconfirmed resend
      per stage, channel-less guardians skipped, late séance join treated as a crossing;
      property P17 with generated crossings, reconnects, reloads from storage and alarms
    - Files: `apps/worker/src/room/alerts.ts`, `apps/worker/test/room/alerts.prop.test.ts`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_
  - [ ] 3.3 `guardian_notified`
    - Test first: emitted once on Telegram ok or matching ack; never on pairing, connect,
      failed send, stale ack or ack from another guardian
    - Files: `apps/worker/src/room/core.ts`, `apps/worker/test/room/notified.test.ts`
    - _Requirements: 10.1, 10.2_
  - [ ] 3.4 Pairing, Hang up now and new codes
    - Test first: pair adds guardian once, used and full replies, chat mismatch ignored, one
      `hangup_request` per guardian per 10 s, station ack relayed, 10 codes per session;
      property P26
    - Files: `apps/worker/src/room/core.ts`, `apps/worker/test/room/pairing.prop.test.ts`
    - _Requirements: 7.2, 7.3, 7.5, 7.6, 7.7, 8.3, 8.4, 9.1, 9.2_
  - [ ] 3.5 Session end and expiry
    - Test first: `end_session` and alarm emit `session_ended`, close all, `delete_all`; every
      later event rejected (P18 on the reducer); `nextAlarm` never later than `expiresAt`
    - Files: `apps/worker/src/room/core.ts`, `apps/worker/test/room/end.prop.test.ts`
    - _Requirements: 2.3, 11.1, 11.2_
  - [ ] 3.6 Property P27
    - Generated utterances carry a random marker; assert it is absent from `alert` messages and
      `telegram_taar` effects
    - Files: `apps/worker/test/room/taar-privacy.prop.test.ts`
    - _Requirements: 6.1_

- [ ] 4. Telegram
  - [ ] 4.1 Taar renderer and strings
    - Test first: en example text, uppercase only for `en`, hi/ta and English fallback, two
      buttons, callback data `H<sid><gid>` within 64 bytes
    - Files: `apps/worker/src/telegram/taar.ts`, `apps/worker/src/i18n/strings.ts`,
      `apps/worker/test/telegram/taar.test.ts`
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
  - [ ] 4.2 API client
    - Test first: 2.5 s abort, `ok: false` on 4xx/5xx/abort/throw, logs hold method and status
      only (spy on `console`)
    - Files: `apps/worker/src/telegram/client.ts`, `apps/worker/test/telegram/client.test.ts`
    - _Requirements: 5.7, 14.1_
  - [ ] 4.3 Update schema and classifier
    - Test first: `/start <code>`, `/start@KeenOperatorBot <code>`, bare `/start`, callback,
      edited messages and junk → `ignore`
    - Files: `apps/worker/src/telegram/update.ts`, `apps/worker/test/telegram/update.test.ts`
    - _Requirements: 8.2_

- [ ] 5. Durable Object and routes
  - [ ] 5.1 Storage mapping and effect runner
    - Test first with fake ports: socket effects before Telegram, Telegram results fed back,
      `deleteAlarm` before `deleteAll`, delete failure re-arms the alarm
    - Files: `apps/worker/src/room/{storage,effects}.ts`, `apps/worker/test/room/effects.test.ts`
    - _Requirements: 5.4, 5.7, 11.1_
  - [ ] 5.2 `SessionRoom` class
    - Thin wiring of RPC, hibernation handlers, ping auto-response and alarm to `roomStep`;
      covered by the fake-room integration tests and task 8.1
    - Files: `apps/worker/src/session-room.ts`, `apps/worker/test/support/fake-room.ts`
    - _Requirements: 3.1, 3.4, 11.1_
  - [ ] 5.3 `POST /api/sessions` and `POST /api/sessions/:id/pairing-code`
    - Test first: response schema, `expiresAt` + 60 min, fragment-only tokens, demo link only in
      `demo` mode, 415/400, 429 at 20/day, Bearer check on the pairing route
    - Files: `apps/worker/src/routes/sessions.ts`, `apps/worker/src/app.ts`,
      `apps/worker/test/routes/sessions.test.ts`
    - _Requirements: 1.1–1.7, 7.5_
  - [ ] 5.4 WebSocket upgrade route
    - Test first: Origin rules (prod, localhost pair, missing, foreign), subprotocol token,
      role mismatch 401, ended 410, `keen.v1` echoed
    - Files: `apps/worker/src/routes/ws.ts`, `apps/worker/test/routes/ws.test.ts`
    - _Requirements: 3.1, 3.2, 3.3_
  - [ ] 5.5 Telegram webhook route
    - Test first: property P25; pairing replies (paired, used, expired, full); callback routed
      and answered; invalid update → 200; no update body in logs
    - Files: `apps/worker/src/routes/telegram.ts`, `apps/worker/test/routes/telegram.prop.test.ts`
    - _Requirements: 7.2, 7.3, 7.4, 8.1, 8.2, 8.3, 14.1_

- [ ] 6. Station and séance client
  - [ ] 6.1 Switchboard socket client
    - Test first with a fake WebSocket: subprotocol token, reconnect backoff (1, 2, 4, 8, max
      15 s), `ServerMessageSchema` parsing, `notified` state, `hangup_request` event, no shared
      storage keys per role
    - Files: `apps/web/src/switchboard/client.ts`, `apps/web/src/switchboard/client.test.ts`
    - _Requirements: 9.3, 10.3, 12.2_
  - [ ] 6.2 Cut-in line choice
    - Test first with fake timers: notified before speech → `cutin.alerted`; none within 3 s →
      `cutin.listening`; no guardian channel → no wait; late notice → no second speech,
      `station.family.alerted` shown
    - Files: `apps/web/src/switchboard/cut-in-line.ts`, `apps/web/src/switchboard/cut-in-line.test.ts`
    - _Requirements: 10.4, 10.5_

- [ ] 7. Webhook registration script
  - [ ] 7.1 `scripts/telegram-webhook.mjs`
    - Test first with injected `fetch`, `readSecret` and output: `setWebhook` body, `--check`,
      missing secret exits 1 naming the entry, output never contains either secret. Add
      `"telegram:webhook"` to the root `package.json`
    - Files: `scripts/telegram-webhook.mjs`, `scripts/lib/telegram-webhook.mjs`,
      `apps/worker/test/scripts/telegram-webhook.test.ts`, `package.json`
    - _Requirements: 13.1, 13.2, 13.3_

- [ ] 8. End to end
  - [ ] 8.1 Demo guardian in a second tab
    - Playwright + axe against `pnpm dev`: create a `demo` session, open `demoGuardianUrl` in a
      second tab, send a verdict and an alert, guardian acks, station gets `guardian_notified`,
      Hang up now reaches the station, `end_session` closes both
    - Files: `tests/e2e/demo-guardian.spec.ts`
    - _Requirements: 3.1, 9.1, 10.1, 12.1_
  - [ ] 8.2 Live Telegram check (owner)
    - Owner runs `pnpm telegram:webhook` and `pnpm deploy`, pairs a chat, receives a taar,
      presses both buttons; log the result without chat IDs in docs/KIRO_LOG.md
    - _Requirements: 6.3, 7.2, 8.3_

- [ ] 9. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm secret-scan`, `pnpm build` pass;
    coverage ≥ 80% for `apps/worker/src/{auth,room,telegram,routes}` and the web switchboard.
