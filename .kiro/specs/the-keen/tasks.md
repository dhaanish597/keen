# Tasks: The keen

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [the-keen]`, where scope is `web`, `e2e` or `docs`. Run
`pnpm typecheck`, `pnpm test` and `pnpm check-size` before each commit.

Depends on: live-station tasks 1.2 (i18n), 4.1 (`stationStep`, `PersistSnapshot`) and 4.3
(`playLine`, voice manifest); guardian-switchboard tasks 1.3 (`taar.telegram.keen`), 6.2 (socket
client) and 7.1 (`renderTaar`). Tasks 2, 3 and 4.1 have no dependencies and can start at once.

**Blunt order:** 2, 3.1–3.2, 5.1 and 6.1 give the judge path its stage-5 moment. Recording (4.2,
4.3) needs the owner at the station device and is the first thing to cut; the operator fallback
line then plays instead.

- [ ] 1. Catalogue and decisions
  - [x] 1.1 Add P33–P36 to `.kiro/steering/pbt-honesty.md` (owner approves) and record the design
    decisions in docs/DECISIONS.md
    - Files: `.kiro/steering/pbt-honesty.md`, `docs/DECISIONS.md`. Commit scope `docs`
    - _Requirements: 1.2, 3.1, 6.2, 8.2_

- [ ] 2. The card
  - [x] 2.1 Hold reducer
    - Test first: examples at 1,999 / 2,000 / 2,001 ms, key repeat ignored, blur and pointer leave
      cancel, `done` never reverts; property P34 with generated event streams
    - Files: `apps/web/src/keen/hold.ts`, `apps/web/src/keen/hold.prop.test.ts`
    - _Requirements: 3.1, 3.2_
  - [x] 2.2 `useHold` and `KeenCard`
    - Test first (Testing Library, fake timers): `alertdialog` with labels, focus on the action,
      Escape and outside taps ignored, progress text and one announcement, `onComplete` once,
      reduced motion skips the fade, same render in calm and night modes, action ≥ 64 px
    - Files: `apps/web/src/keen/{useHold.ts,KeenCard.tsx,KeenCard.test.tsx}`, `apps/web/src/index.css`
    - _Requirements: 2.1, 2.3, 2.4, 3.3, 3.4_

- [ ] 3. Sound
  - [x] 3.1 Envelope model, limits and the shared audio context
    - Test first: `peakDbfs` on known gains, every `checkSound` rule (peak, attack, first attack,
      duration, phrase count, onset rate, rising pitch); context created only inside a gesture
      handler and shared by station and séance
    - Files: `apps/web/src/audio/{envelope,context}.ts`, `apps/web/src/audio/envelope.test.ts`
    - _Requirements: 8.1, 8.3_
  - [x] 3.2 Keen, cue and intrusion specs
    - Test first: property P35 for every setting and for generated specs; Calm is one phrase and
      −6 dB on cues; Off has no phrases
    - Files: `apps/web/src/audio/sounds.ts`, `apps/web/src/audio/sounds.prop.test.ts`
    - _Requirements: 8.2, 8.3, 8.4_
  - [x] 3.3 Scheduler and voice gain
    - Test first with a fake `AudioContext`: ramps match the spec, stop function cancels,
      unchecked spec throws in tests; `normaliseGain` targets −6 dBFS and caps at 4×
    - Files: `apps/web/src/audio/{schedule,voice-gain}.ts`, tests next to them
    - _Requirements: 8.1_

- [ ] 4. Private data on the station
  - [x] 4.1 Secret-word mask
    - Test first: examples (Hindi word in a Hinglish line, case, punctuation, word inside a longer
      word stays); property P36 (mask part) with Latin, Devanagari and Tamil words
    - Files: `apps/web/src/private/mask.ts`, `apps/web/src/private/mask.prop.test.ts`
    - _Requirements: 6.3_
  - [x] 4.2 Private store and recorder
    - Test first: memory store contract; `openPrivateStore` against the same contract in
      Playwright (jsdom has no IndexedDB); `pickMimeType` order; recorder stops at 15 s and stops
      the tracks; quota and denial errors surface as calm states
    - Files: `apps/web/src/private/{store,recorder}.ts`, tests next to them
    - _Requirements: 5.1, 5.3, 5.4, 6.2_
  - [x] 4.3 Record and secret-word setup steps
    - Test first: suggested script text, play, re-record, delete, skip; `persist()` result shown;
      secret word 1–32 characters, "we have one but won't type it" stores `has: true` only;
      Settings reveals the word only during a 2 s hold and can delete it
    - Files: `apps/web/src/setup/{RecordStep,SecretWordStep}.tsx`, tests
    - _Requirements: 5.1, 5.2, 5.5, 6.1, 6.4_

- [ ] 5. Station keen
  - [x] 5.1 Plan and trigger
    - Test first: `planKeenSequence` for every combination (Sound, voice, secret word, vibration,
      operator line present or not), at most 30 s, never a line containing the word; `stationStep`
      starts it once and reopens the card silently after a reload; property P33 (station part)
    - Files: `apps/web/src/keen/{sequence,keen-flags}.ts`, `apps/web/src/station/core/station-step.ts`,
      `apps/web/src/keen/sequence.prop.test.ts`
    - _Requirements: 1.1, 1.2, 4.1, 4.2, 4.3, 4.4, 4.5_
  - [x] 5.2 Station card wiring
    - Test first: rite line variant, other panels hidden except the help footer, Hang up now swaps
      the headline and speaks once, close records `closed` and keeps the stage-5 border
    - Files: `apps/web/src/station/ui/StationScreen.tsx`, `apps/web/src/keen/StationKeen.tsx`, test
    - _Requirements: 2.2, 2.5, 2.6, 3.5_
  - [x] 5.3 Privacy property on the orchestrator
    - Property P36 (spy part): generated setup and call histories through `useStation` with fakes
      for `fetch`, `WebSocket`, `console`, both storages; no captured value holds the word or clip
    - Files: `apps/web/src/station/station-privacy.prop.test.ts`
    - _Requirements: 5.3, 6.2_

- [x] 6. Guardian keen
  - [x] 6.1 Séance trigger, card and sound
    - Test first: `seanceKeenStep` plays once (P33, séance part), locked audio shows the note and
      plays on the next tap while open, Hang up now sends and shows sent then seen, close needs the
      hold; nickname in the headline
    - Files: `apps/web/src/seance/{seance-keen.ts,SeanceKeen.tsx}`, tests next to them
    - _Requirements: 1.3, 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x] 6.2 Sound setting
    - Test first: defaults by setup answer, stored in `keen.settings`, off note shown
    - Files: `apps/web/src/settings/SoundSetting.tsx`, test
    - _Requirements: 8.4_

- [ ] 7. End to end and checks
  - [x] 7.1 Keen E2E (Playwright + axe)
    - Replay to stage 5: card on station and demo séance, axe clean, 7:1 contrast on the card,
      1.9 s hold stays open, 2.1 s hold closes, reload does not reopen; IndexedDB round trip of a
      fake clip; the stage-5 taar body is checked in guardian-switchboard's tests
    - Files: `tests/e2e/keen.spec.ts`, `tests/e2e/support/contrast.ts`. Stage 5 is reached on the
      station itself (fake recogniser, real engine), once on a mocked service and once on a demo room
      of the local Worker with the séance card in a second tab; the Replay page is not needed. Holds
      run on Playwright's fake clock. `checkStoreContract` runs in the page against real IndexedDB
    - _Requirements: 2.3, 3.1, 3.5, 7.6_
  - [ ] 7.2 Listening and recording check (owner)
    - Record `family.keen` on the F15; play the keen on a laptop séance; confirm calm levels and no
      siren quality; log the result in docs/KIRO_LOG.md
    - _Requirements: 4.1, 8.2, 8.3_

- [ ] 8. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm build` pass; coverage ≥ 80% for
    `apps/web/src/{keen,audio,private,seance}`.
