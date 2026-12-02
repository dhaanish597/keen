# Tasks: Bugfix Android device findings
Each task is test-first (write the failing test, run it, see it fail on the current code, then
fix) and is one commit: `fix(web): T<n.m> <summary> [bugfix-android-device]`.
Run `pnpm --filter @keen/web typecheck` and its tests before each commit. Never weaken a property.
Requirements: `bugfix.md` in this folder.
- [x] 1. Bug 1: the cut-in waits for Android's voices
  - [x] 1.1 Prime and wait
    - Test first: a fake synth whose `getVoices()` returns `[]` on the first call and a list after
      `voiceschanged`; the stage-3 line resolves to `tts` and `speak` is called. With no event
      the wait ends at 1,500 ms (fake timers) and the line resolves as today. Starting to listen
      calls `getVoices()` once
    - Files: `apps/web/src/station/speech/voices.ts` (or a new `voice-ready.ts`),
      `apps/web/src/station/effects.ts`, the station start path, tests next to them
    - _Requirements: bugfix 1 (Expected 1, 2)_
  - [x] 1.2 Text lines are not called spoken
    - Test first: a cut-in that resolved to text shows the line without "Keen spoke on the call"
    - _Requirements: bugfix 1 (Expected 3)_
- [x] 2. Bug 2: pending interims become finals
  - [x] 2.1 Recogniser
    - Test first, with the verbatim interims from bugfix.md: interims `that is not possible with
      k` then a reset list starting `do` give a final `that is not possible with k`; an interim
      then `end` gives a final; an interim then `aborted` during a pause gives a final; an
      interim then its own final gives one final, not two; a growing interim gives one final
    - Files: `apps/web/src/station/speech/recognizer.ts`, `recognizer.test.ts`
    - _Requirements: bugfix 2 (Expected 1 to 5)_
  - [x] 2.2 Property
    - For any sequence of interim/final/reset/end events, every non-empty interim that was not
      followed by a continuing interim or a final is emitted as a final exactly once, in order
    - _Requirements: bugfix 2 (Expected 3, 4)_
- [x] 3. Bug 3: the pair step refreshes the paired list
  - [x] 3.1 Poll while visible
    - Test first (fake timers): the list is fetched every 5 s while the code is live and the
      document is visible; not after expiry, unmount or `visibilitychange` to hidden; once on
      becoming visible; the code itself is fetched once. A new guardian is announced once
    - Files: `apps/web/src/setup/usePairing.ts`, `PairStep.tsx`, tests, `locales/en.json` and the
      pending hi/ta mechanism for the new key
    - _Requirements: bugfix 3 (Expected 1 to 3)_
- [x] 5. Bug 4: the pair page points to the standby view
  - [x] 5.1 Done state links to `/seance`
    - Test first: after "Use this browser" succeeds, a primary `.btn-plate` link to `/seance` is
      shown with a new i18n key; it is absent before pairing and on errors; axe stays clean
    - Files: `apps/web/src/switchboard/pair/PairPage.tsx`, its test, `locales/en.json`, pending
    - _Requirements: bugfix 4 (Expected 1, 2)_
- [ ] 4. Device re-check (orchestrator, over USB debugging)
  - [ ] 4.1 Redeploy, repeat the F15 run; the cut-in is heard by the laptop microphone; log in
    docs/KIRO_LOG.md
