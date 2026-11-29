# Tasks: Live station

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [live-station]`, where scope is `web`, `scripts`, `e2e`
or `docs`. Run `pnpm typecheck`, `pnpm test` and `pnpm check-size` before each commit.

Depends on: redaction-privacy (`redact`, `redactWindow`), scam-engine (`step`, `VerdictSchema`,
`AnalyzeResponseSchema`), guardian-switchboard tasks 1.3, 5.1, 5.2, 5.4 and 6.2 (shared keys,
station routes, sessions, socket client, cut-in line), ai-signal-layer task 4.6 (analyze route),
and the-keen tasks 2.1, 3.1 and 4.1 (hold reducer, shared audio, secret-word mask).

**Blunt order:** 2–4 and 6.1 make a working station on the judge path (Replay feeds the same
pipeline). Setup polish (5.2, 5.3) and the stage-4 layout (6.3) come next. If time runs out, cut
operator lines (4.3 falls back to `speechSynthesis`) before cutting anything else.

- [ ] 1. Foundations
  - [x] 1.1 Catalogue and decisions
    - Add P29–P32 to `.kiro/steering/pbt-honesty.md` (owner approves); record the design
      decisions in docs/DECISIONS.md
    - Files: `.kiro/steering/pbt-honesty.md`, `docs/DECISIONS.md`. Commit scope `docs`
    - _Requirements: 5.3, 7.2, 8.1, 8.2_
  - [x] 1.2 i18n module, station locale files and the locale check
    - Test first: `t` falls back to English and fills `{name}` placeholders; the check fails on a
      missing key, a placeholder mismatch, and a pending string in a demo build (P21). Add
      `pnpm check-locales` to CI and a locale-save hook in `.kiro/hooks/`
    - Files: `apps/web/src/i18n/{t.ts,I18nProvider.tsx,t.test.ts}`,
      `apps/web/src/locales/{en,hi,ta,pending}.json`, `scripts/check-locales.mjs`,
      `scripts/test/check-locales.test.mjs`, `package.json`, `.github/workflows/ci.yml`,
      `.kiro/hooks/locale-parity.json`. If guardian-switchboard task 1.3 lands first with
      `packages/engine/locales/`, it adds the check instead and this task extends it
    - _Requirements: 10.1, 10.2_
  - [x] 1.3 Settings store and routes
    - Test first: `SettingsSchema` parse and reset on bad JSON; path switch renders `/`, `/setup`
      and keeps `/spike`
    - Files: `apps/web/src/settings/settings-store.ts`, `apps/web/src/App.tsx`, tests next to them
    - _Requirements: 1.3, 2.2_

- [ ] 2. Speech
  - [x] 2.1 Port the recogniser
    - Move `recognizer`, `dedupe`, `echo`, `speak`, `voices` and their tests from `spike/` to
      `station/speech/`; the spike imports from the new place. Test first: `shouldDropFinal`
      drops during-speech and high-overlap finals, keeps a short-after final with low overlap
    - Files: `apps/web/src/station/speech/*.ts`, `apps/web/src/station/config.ts`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
  - [x] 2.2 Tamil gate
    - Test first: `ta` UI with `LIVE_SPEECH_LANGS.ta = null` listens in `en-IN` and shows
      `station.speech.ta_pending`
    - Files: `apps/web/src/station/config.ts`, `apps/web/src/station/speech/lang.test.ts`
    - _Requirements: 4.6_

- [ ] 3. Pipeline and model calls
  - [x] 3.1 Hold-back and window
    - Test first: examples (number split across two finals, timer release, digit-ending second
      final); property P32 with generated finals and ticks
    - Files: `apps/web/src/station/pipeline/{holdback,window,ends-in-digit}.ts`,
      `apps/web/src/station/pipeline/holdback.prop.test.ts`
    - _Requirements: 5.2, 5.3_
  - [x] 3.2 Analyze scheduler and client
    - Test first with fake timers and `fetch`: 1.2 s debounce, one in flight, 40 cap, 429 pauses
      60 s, 401 stops, 8 s timeout, schema failure counts as failed, Bearer header, no text in logs
    - Files: `apps/web/src/station/analyze/{scheduler,client}.ts`, tests next to them
    - _Requirements: 5.4, 5.6, 6.1_
  - [x] 3.3 Local step and candidate step
    - Test first: a final runs `step` at once with no candidates; a response runs `step` with the
      sent window; candidates for an utterance outside that window are dropped by the engine
    - Files: `apps/web/src/station/pipeline/engine-bridge.ts`, test next to it
    - _Requirements: 5.1, 5.5_

- [ ] 4. Station core and speech output
  - [x] 4.1 `stationStep` and persistence
    - Test first: examples for each rule in the design; properties P29, P30 and P31 with generated
      histories, ticks and reload points
    - Files: `apps/web/src/station/core/{station-state,station-step,persist}.ts`,
      `apps/web/src/station/core/station-step.prop.test.ts`; create `apps/web/src/keen/keen-flags.ts`
      (`KeenFlagsSchema` only) if the-keen task 5.1 has not, so `PersistSnapshot` can include it
    - _Requirements: 7.2, 8.1, 8.2, 9.1_
  - [x] 4.2 Intrusion tone
    - Test first: the tone schedule (0.15 s on, 4.85 s off, ≤ 3 repeats) passes `checkSound`
      under `STATION_CUE_LIMITS`; nothing plays when Sound is Off. Needs the-keen task 3.1
      (shared `apps/web/src/audio/`, which also creates the context only from a user gesture)
    - Files: `apps/web/src/station/audio/intrusion-tone.ts`, test next to it
    - _Requirements: 3.1, 8.4_
  - [x] 4.3 Lines: operator, speech synthesis or text
    - Test first: `resolveLine` order, manifest parse, `playLine` resolves once on end, error and
      the 20 s fallback, recognition paused before and resumed after
    - Files: `apps/web/src/station/lines.ts`, `apps/web/public/voice/manifest.json`, test
    - _Requirements: 8.3, 4.4_

- [ ] 5. Screens
  - [x] 5.1 Consent screen
    - Test first: shown first without a stored consent, every required statement present, no
      microphone request before "I agree", asked again on a version change
    - Files: `apps/web/src/setup/ConsentScreen.tsx`, test
    - _Requirements: 1.1, 1.2, 1.3_
  - [x] 5.2 Setup steps
    - Test first with a fake `fetch`: language, for-whom (calm and Sound default), nickname limit,
      `POST /api/stations` success stores `keen.station`, failure keeps answers and offers both
      actions, every step skippable and reachable from Settings
    - Files: `apps/web/src/setup/{SetupFlow,LanguageStep,ForWhomStep,NicknameStep}.tsx`, tests
    - _Requirements: 2.1, 2.2, 2.3, 2.5_
  - [x] 5.3 Pairing step with QR code
    - Add `uqr@0.1.3` to `@keen/web` (zero dependencies; a QR encoder is real work). Test first:
      QR encodes `pairUrl` (decoded in the test), share and Telegram links, guardian list without
      names, unpair confirmation, new code on expiry
    - Files: `apps/web/src/setup/PairStep.tsx`, `apps/web/package.json`, test
    - _Requirements: 2.4_
  - [x] 5.4 Start and stop listening
    - Test first with fakes: gesture creates the context, wake lock requested and re-acquired on
      visibility, session and socket opened after, local-only on failure, mic denied message,
      stop sends `end_session` and clears memory
    - Files: `apps/web/src/station/{useStation.ts,wake-lock.ts}`, tests
    - _Requirements: 3.1–3.5, 6.2_

- [ ] 6. Station view
  - [x] 6.1 Meter, rite card, badge and help footer
    - Test first: plain labels only, live region announces once per change, rite per stage, badge
      on and off, footer on every screen with `tel:1930`
    - Files: `apps/web/src/station/ui/{StationScreen,Meter,RiteCard,DegradedBadge,HelpFooter}.tsx`, tests
    - _Requirements: 6.1, 6.3, 6.4, 7.1, 7.3, 10.3_
  - [x] 6.2 Hang-up prompt
    - Test first: shown, title spoken once, `ack` sent, closes only after a 2 s hold, never by
      itself; a second request while open adds no dialog
    - Files: `apps/web/src/station/ui/HangupPrompt.tsx`, test
    - _Requirements: 9.1, 9.2, 9.3_
  - [x] 6.3 Escalation layout
    - Test first: border widths by stage, stage 4 hides the listed panels and adds 10% text, no
      animation under reduced motion or calm mode, one animated element at a time
    - Files: `apps/web/src/station/ui/StationScreen.tsx`, `apps/web/src/index.css`, test
    - _Requirements: 7.4, 7.5, 7.6, 10.4_

- [ ] 7. End to end and device
  - [x] 7.1 Station E2E (Playwright + axe)
    - Fake recogniser drives stages 0 → 4, cut-in text, demo guardian joins, family alerted text,
      hang-up prompt; axe clean at stages 0, 3 and 4 in both modes; 360 px viewport
    - Files: `tests/e2e/station.spec.ts`
    - _Requirements: 7.1, 8.2, 9.1, 10.4_
  - [ ] 7.2 Device check (owner)
    - Samsung F15 Chrome beside a phone on speaker; en, hi, and ta if it works; log restarts, echo
      drops and audibility in docs/KIRO_LOG.md; set `LIVE_SPEECH_LANGS.ta` only if Tamil passes;
      then delete `apps/web/src/spike/` in its own commit
    - _Requirements: 4.1, 4.5, 4.6_

- [ ] 8. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm check-locales`, `pnpm build` pass;
    coverage ≥ 80% for `apps/web/src/station` and `apps/web/src/setup`.
