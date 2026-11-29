# Tasks: Séance view

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [seance-view]`, where scope is `web`, `worker`, `engine`,
`e2e` or `docs`. Run `pnpm typecheck`, `pnpm test` and `pnpm check-size` before each commit. Test
fixtures use obviously fake tokens that do not match the secret-guard patterns.

Depends on: guardian-switchboard tasks 1.2, 4.1, 5.3, 5.5 and 6.2 (schemas, room reducer, guardian
live route, upgrade route, socket client); live-station tasks 1.2 and 1.3 (i18n, settings store,
path switch) and 6.1 (`HelpFooter`); the-keen tasks 2.2 and 6.1 (`KeenCard`, `SeanceKeen`).

**Blunt order:** 1.2, 2.1–2.4, 4.1–4.4 and 5.1 are on the judge path (Replay's second tab). The
atmosphere (2.5, 4.5) comes next. Standby and "pair this browser" (2.7, 4.6 menu parts) are the first
thing to cut; Telegram covers closed pages. Task group 7 is optional and blocked (see 7.0).

- [x] 1. Foundations
  - [x] 1.1 Catalogue and decisions
    - Add P37–P40 to `.kiro/steering/pbt-honesty.md` (owner approves; P41 only with group 7);
      record the design decisions in docs/DECISIONS.md
    - Files: `.kiro/steering/pbt-honesty.md`, `docs/DECISIONS.md`. Commit scope `docs`
    - _Requirements: 4.2, 5.1, 7.3, 8.2_
  - [x] 1.2 Room data for the séance (coordinate with the switchboard lane first)
    - Test first: guardian snapshots carry `seance` with the receiving `gid`, station snapshots do
      not; `presence` reaches guardian sockets without chat IDs; `isLive` answers true only for the
      current session and has no effect without one; `SeanceMetaSchema` and
      `SeanceStatusResponseSchema` parse
    - Files: `packages/engine/src/switchboard/{room-messages,api}.ts`, `apps/worker/src/room/core.ts`,
      `apps/worker/src/session-room.ts`, `apps/worker/test/room/seance-meta.test.ts`,
      `packages/engine/test/switchboard/room-messages.test.ts`
    - _Requirements: 3.1, 3.2, 6.1_
  - [x] 1.3 Séance locale keys
    - Add the `seance.*` and `stage.<n>.folklore` keys in English; Hindi and Tamil drafts stay pending
      until the owner reviews them; P21 parity passes
    - Files: `apps/web/src/locales/{en,hi,ta,pending}.json`
    - _Requirements: 4.1, 10.1_

- [x] 2. Pure cores
  - [x] 2.1 Route and token store
    - Test first: `/seance/<sid>#t=…`, `/seance`, bad ids and fragments → `invalid`; fragment stripped;
      live token in `sessionStorage` until `exp`, demo token never in any storage; no token in
      `localStorage`
    - Files: `apps/web/src/seance/{route,token-store}.ts`, tests next to them
    - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - [x] 2.2 Transcript merge
    - Test first: examples (duplicate id, out-of-order `t`, cap at 200, a digit run re-redacted);
      property P37 (merge part) with the engine's redaction arbitraries
    - Files: `apps/web/src/seance/core/transcript.ts`, `apps/web/src/seance/core/transcript.prop.test.ts`
    - _Requirements: 5.1, 5.3_
  - [x] 2.3 Hang-up gate
    - Test first: examples at 9,999 / 10,000 ms, closed socket, ack → seen, 10 s without ack →
      unconfirmed; property P38 with generated presses, flaps and reload points
    - Files: `apps/web/src/seance/core/hangup-gate.ts`, `apps/web/src/seance/core/hangup-gate.prop.test.ts`
    - _Requirements: 7.2, 7.3, 7.4_
  - [x] 2.4 `seanceStep` and persistence
    - Test first: snapshot merge, ack only after `banner_rendered` and once per alert, keen effect on
      stage 5, 4003 → unpaired, status check once per outage, ended states clear lines and token and
      ignore later events; properties P39 and P37 (reducer part, with storage spies)
    - Files: `apps/web/src/seance/core/{seance-state,seance-step,persist}.ts`,
      `apps/web/src/seance/core/seance-step.prop.test.ts`
    - _Requirements: 3.5, 3.6, 4.2, 6.3, 6.4, 8.1, 9.1, 9.2, 9.4_
  - [x] 2.5 Atmosphere
    - Test first: the table per stage; calm and reduced motion give none; property P40
    - Files: `apps/web/src/seance/core/atmosphere.ts`, `apps/web/src/seance/core/atmosphere.prop.test.ts`
    - _Requirements: 8.1, 8.2, 8.3_
  - [x] 2.6 Risk band and pressure spans
    - Test first: bands at the cut-in and keen risk thresholds read from `ENGINE_CONFIG`; spans for
      lexicon `URGENCY_THREAT` phrases in en, Hinglish and Tanglish; spans never change the reducer
    - Files: `apps/web/src/seance/core/{risk-band,pressure-spans}.ts`, tests next to them
    - _Requirements: 4.3, 5.4_
  - [x] 2.7 Standby poll schedule
    - Test first: ≤ 1 poll per key per 20 s, none while hidden, at most 3 keys, 401 removes the key
    - Files: `apps/web/src/seance/standby.ts`, test next to it
    - _Requirements: 2.1, 2.4_

- [x] 3. Worker
  - [x] 3.1 `GET /api/seance/status`
    - Test first with a fake room: valid guardian token → live or ended; station token, tampered or
      expired → 401; 30 per client key per hour → 429; no token in logs; add
      `seanceStatusPerIpHour` to `LIMITS`
    - Files: `apps/worker/src/routes/seance.ts`, `apps/worker/src/limits/policy.ts`, `apps/worker/src/app.ts`,
      `apps/worker/test/routes/seance-status.test.ts`
    - _Requirements: 3.2_

- [x] 4. Screens
  - [x] 4.1 `useSeance` wiring
    - Test first with a fake `WebSocket`, fake `fetch` and fake timers: connects with the stored
      token, runs effects, reconnect backoff and visible-again reconnect, status call after 3 failures
    - Files: `apps/web/src/seance/useSeance.ts`, test next to it; `apps/web/src/App.tsx` route
    - _Requirements: 1.1, 3.3, 3.5, 9.3_
  - [x] 4.2 Meter, risk panel and transcript
    - Test first: plain label first, folklore secondary, live region once per change, risk text and
      band, explanation keys only, lines as text nodes, "Heard on the call", follow and latest button,
      stage-4 underline also shown as a non-colour style
    - Files: `apps/web/src/seance/ui/{SeancePage,SeanceMeter,RiskPanel,Transcript}.tsx`, tests
    - _Requirements: 4.1, 4.3, 5.1, 5.2, 5.4, 5.5_
  - [x] 4.3 Switchboard lamps and taar banner
    - Test first: one jack per guardian, "You" marked, text per state, cord plug motion off under
      reduced motion; banner text from keys, `role="alert"` once, `banner_rendered` dispatched after
      commit, replaced only by a higher stage
    - Files: `apps/web/src/seance/ui/{Switchboard,TaarBanner}.tsx`, tests
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
  - [x] 4.4 Hang up now and the keen host
    - Test first: shown at every stage while open, disabled offline and during the cooldown, the
      sent, seen and unconfirmed texts; `SeanceKeen` opened from the keen effect and its button
      dispatches `hangup_pressed` through the same gate
    - Files: `apps/web/src/seance/ui/HangupButton.tsx`, `apps/web/src/seance/ui/SeancePage.tsx`, tests
    - _Requirements: 7.1–7.5, 8.1_
  - [x] 4.5 Atmosphere layers and calm mode
    - Test first: layers rendered from `atmosphereFor` outside the text plate; calm toggle and
      `prefers-reduced-motion` remove them; layers pause while hidden; no sound outside the-keen
    - Files: `apps/web/src/seance/ui/Atmosphere.tsx`, `apps/web/src/index.css`, test
    - _Requirements: 8.1–8.4_
  - [x] 4.6 State screens and menu
    - Test first: standby, not-paired, ended, replaced, expired and unpaired screens with the help
      footer and no reconnect; privacy note and demo label; menu with language, calm mode and the
      pair offer only in live mode without a guardian key
    - Files: `apps/web/src/seance/ui/{SeanceStates,SeanceMenu}.tsx`, tests
    - _Requirements: 2.1–2.3, 9.1–9.4, 10.1, 10.3_

- [ ] 5. End to end and device
  - [x] 5.1 Séance E2E (Playwright + axe)
    - Demo session from Replay, demo link in a second tab, stages 0 → 5, banner, Hang up now seen on
      the station, session end shows the deleted state; axe at stages 0, 3, 4, 5 in both modes;
      360 px; reduced motion emulated; no `seance` text in `localStorage`
    - Files: `tests/e2e/seance.spec.ts`
    - _Requirements: 4.2, 6.3, 7.2, 9.1, 10.2_
  - [ ] 5.2 Device check (owner)
    - Android Chrome on mobile data: background the tab for 2 minutes, return, confirm reconnect and
      no meter drop; open a real Telegram "Join the séance" link; log in docs/KIRO_LOG.md
    - _Requirements: 3.3, 3.4, 4.2_

- [ ] 6. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm check-locales`, `pnpm build` pass;
    coverage ≥ 80% for `apps/web/src/seance` and `apps/worker/src/routes/seance.ts`.

- [~] 7. (Optional, Should) Guardian voice note. Dropped per D52: it would send audio through Keen, which safety rule 2 forbids.
  - [~] 7.0 Privacy gate (owner) (dropped per D52)
    - Owner amends safety-privacy rule 2, the station consent text and PRIVACY.md; privacy-auditor
      reviews this design and writes `.kiro/reports/privacy-voicenote-<date>.md`; add P41 to the
      catalogue. Commit scope `docs`
    - _Requirements: 11.1_
  - [~] 7.1 Room relay (dropped per D52)
    - Test first: the station's `voicenoteAllowed` flag reaches guardian snapshots; a binary frame
      from a guardian is forwarded to the station socket only; > 48 KB, wrong
      role, no station socket, 30 s and 5-per-session limits; property P41 (room part) with storage
      and log spies across hibernation reloads
    - Files: `apps/worker/src/room/voicenote.ts`, `apps/worker/src/session-room.ts`,
      `apps/worker/test/room/voicenote.prop.test.ts`
    - _Requirements: 11.3_
  - [~] 7.2 Station playback and setting (dropped per D52)
    - Test first: off by default; note queued behind current speech, recognition paused, played
      once, dropped after play or 60 s; property P41 (station part)
    - Files: `apps/web/src/station/voicenote/{inbox,VoiceNoteSetting}.ts(x)`, tests
    - _Requirements: 11.2, 11.4_
  - [~] 7.3 Séance recorder (dropped per D52)
    - Test first: hidden unless the station allows it, warning shown before recording, 10 s cap,
      play-back, separate Send, undelivered message; nothing written to storage
    - Files: `apps/web/src/seance/voicenote/{VoiceNote.tsx,send.ts}`, tests
    - _Requirements: 11.2, 11.3_
