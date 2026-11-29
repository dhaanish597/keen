# Tasks: Replay and Graveyard

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [replay-graveyard]`, where scope is `web`, `worker`,
`engine`, `corpus`, `scripts`, `e2e` or `docs`. Run `pnpm typecheck`, `pnpm test` and
`pnpm check-size` before each commit. Test fixtures use obviously fake tokens that do not match the
secret-guard patterns; no task reads the heldout split.

Depends on: live-station tasks 3.2, 4.1, 5.4 and 6.1 (scheduler, `stationStep`, `useStation`,
`StationScreen`); guardian-switchboard tasks 5.4 and 6.2 (demo sessions, socket client); seance-view
task 5.1 (the demo séance); the-keen tasks 2.2 and 5.1 (card, station keen); ai-signal-layer task
4.6 (`/api/analyze`); scam-engine task 10.1 (`step`).

**Blunt order:** 1.3, 2.1–2.4, 3, 4.1–4.4 are the judge path and come first; without them there is
no demo. The Graveyard (5–7) is a Must but minimal; 5.3 (family guess) can ship as `unknown` only
if time runs out. Task 8 is dropped (D52). Group 10 is optional.

- [x] 1. Foundations
  - [x] 1.1 Catalogue and decisions
    - Add P42–P44 to `.kiro/steering/pbt-honesty.md` (owner approves); record the design decisions
      in docs/DECISIONS.md
    - Files: `.kiro/steering/pbt-honesty.md`, `docs/DECISIONS.md`. Commit scope `docs`
    - _Requirements: 1.1, 3.1, 7.2, 9.1_
  - [x] 1.2 Locale keys
    - Add `replay.*`, `graveyard.*` (and `rehearsal.*` only with group 10) in English; Hindi and
      Tamil drafts stay pending; P21 parity passes
    - Files: `apps/web/src/locales/{en,hi,ta,pending}.json`
    - _Requirements: 2.1, 2.2, 7.3, 10.2_
  - [x] 1.3 Station hooks for Replay (coordinate with the live-station lane)
    - Test first: `useStation` accepts an injected recogniser factory, `onTrace`, `beforeClear` and
      scheduler limits; defaults leave live behaviour unchanged; traces carry the objects `step` and
      the analyze client produced
    - Files: `apps/web/src/station/useStation.ts`, `apps/web/src/station/analyze/scheduler.ts`,
      `apps/web/src/replay/trace.ts`, tests next to them
    - _Requirements: 4.1, 4.3, 6.2, 7.1_

- [x] 2. Demo scripts
  - [x] 2.1 `DemoScriptSchema` and `estimateRunS`
    - Test first: valid and invalid lines; id pattern; `estimateRunS` on a hand-computed script at
      1× and 2×
    - Files: `packages/engine/src/demo/demo-script.ts`, `packages/engine/test/demo/demo-script.test.ts`
    - _Requirements: 1.2_
  - [x] 2.2 `validate-demo` and CI
    - Test first on fixture folders: overlap with `data/all/` by hash, a lexicon citing a demo id, a
      missed expectation, too many caller turns, too long at 2×; failures print ids, never text.
      Add `pnpm validate-demo` to root `package.json` and CI; add `demo` to the corpus package
      `files` and exports; add a Demo section to SCHEMA.md and the datasheet
    - Files: `scripts/validate-demo.mjs`, `scripts/lib/demo-validate.mjs`,
      `scripts/test/demo-validate.test.mjs`, `package.json`, `.github/workflows/ci.yml`,
      `packages/corpus/{package.json,SCHEMA.md}`, `scripts/lib/datasheet.mjs`
    - _Requirements: 1.2, 1.3_
  - [x] 2.3 Write the demo scripts
    - keen-scribe drafts 4 scripts (digital arrest en, bank KYC hi, courier/customs ta, benign bank
      callback en) under the SCHEMA.md content rules; hi and ta stay `review: "pending"` until the
      owner reviews them; `pnpm validate-demo` passes. Commit scope `corpus`
    - Files: `packages/corpus/demo/demo.jsonl`
    - _Requirements: 1.1, 1.2, 1.3_
  - [x] 2.4 Web loader
    - Test first: parses the JSONL with `DemoScriptSchema`; a demo build drops `pending` scripts; a
      test fails if any import path under `apps/web/src/replay` points into `packages/corpus/data`
    - Files: `apps/web/src/replay/scripts.ts`, test next to it
    - _Requirements: 1.4_

- [x] 3. Replay core
  - [x] 3.1 Timeline reducer
    - Test first: examples (gap scaling, speech longer than the gap, pause and resume, speed change
      from the next turn, block during a turn); property P42 with generated scripts and events
    - Files: `apps/web/src/replay/timeline.ts`, `apps/web/src/replay/timeline.prop.test.ts`
    - _Requirements: 3.1, 3.4, 3.5_
  - [x] 3.2 Caller voice
    - Test first with a fake `speechSynthesis`: voice chosen by language, rate 1.0 and 1.5, text-only
      timing when Sound is Off or no voice, 20 s fallback resolves once
    - Files: `apps/web/src/replay/caller-voice.ts`, test next to it
    - _Requirements: 3.2, 3.3_
  - [x] 3.3 Scripted source
    - Test first: satisfies the `Recognizer` contract tests from live-station; `pause`/`resume` block
      the timeline; finals carry `r<i>` ids and play-clock times; user turns are emitted but not voiced
    - Files: `apps/web/src/replay/scripted-source.ts`, test next to it
    - _Requirements: 3.2, 3.5, 4.1_

- [ ] 4. Replay screens and the judge path
  - [x] 4.1 Replay page, picker, label and family view
    - Test first with a fake `fetch`: list with default first, demo session created, family view opens
      on the tap and offers copy and QR, local-only fallback on 429, model notice, label visible at
      every stage and over the keen card; no secret word, family voice or credential read
    - Files: `apps/web/src/replay/ui/{ReplayPage,ScriptPicker,FamilyViewOffer,ReplayLabel}.tsx`,
      `apps/web/src/replay/useReplay.ts`, `apps/web/src/App.tsx`, tests
    - _Requirements: 2.1–2.5, 4.2, 4.4_
  - [x] 4.2 Controls and real-call pauses
    - Test first: Play, Pause, 1×, 2× (default), End; timeline blocked while the station speaks, the
      hang-up prompt or keen card is open; Continue or End offered after; at most 8 analyze calls
    - Files: `apps/web/src/replay/ui/ReplayControls.tsx`, `apps/web/src/replay/useReplay.ts`, tests
    - _Requirements: 3.4, 3.5, 4.3, 5.1, 5.2_
  - [x] 4.3 Engine panel
    - Test first: per-turn signals, verdict and analyze rows from traces; lexicon-only shown as
      degraded; closed on phones, open on desktop; at most 60 rows
    - Files: `apps/web/src/replay/ui/EnginePanel.tsx`, test
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 4.4 Replay E2E (Playwright + axe)
    - Default script at 2× with a fixed-rate fake voice: family view tab, cut-in, taar banner, Hang up
      now pauses the timeline, keen card on both tabs within 120 s, label visible throughout; benign
      script stays below the cut-in; axe clean
    - Files: `tests/e2e/replay.spec.ts`
    - _Requirements: 2.2, 3.6, 5.1, 5.2_
  - [ ] 4.5 Judge path check (owner)
    - Time the path with real Chrome voices on desktop and on the Android phone; confirm the run's
      telemetry rows in `/lab`; log both in docs/KIRO_LOG.md
    - _Requirements: 3.6, 6.1_

- [x] 5. Graveyard engine
  - [x] 5.1 Tombstone schemas
    - Test first: closed sets, distinct trail and keys, `max(trail) = maxStage`, extra fields and any
      free string rejected
    - Files: `packages/engine/src/graveyard/schema.ts`, `packages/engine/test/graveyard/schema.test.ts`
    - _Requirements: 7.2, 8.2_
  - [x] 5.2 Stage trail and call summary
    - Test first: trail order of first appearance, LEGIT_MARKER ignored, stage-5 types; property P43
      (summary part) with marker strings in Latin, Devanagari and Tamil
    - Files: `packages/engine/src/graveyard/summary.ts`, `packages/engine/test/graveyard/summary.prop.test.ts`
    - _Requirements: 7.1, 7.2_
  - [x] 5.3 Family lexicon and `guessFamily` (engine lane; train only)
    - Test first: one example per family per language from train, tie → `unknown`, below `minHits`
      → `unknown`; the corpus validator checks `families.json` sources are train ids
    - Files: `packages/engine/lexicon/families.json`, `packages/engine/src/graveyard/family-guess.ts`,
      `packages/engine/test/graveyard/family-guess.test.ts`, `scripts/lib/corpus-validate.mjs`
    - _Requirements: 7.2_

- [x] 6. Graveyard Worker
  - [x] 6.1 Migration `0004_tombstones.sql`
    - Test first on the sqlite adapter: 0001–0004 apply in order; exact columns; CHECKs reject a bad
      status, family, stage or an approved row without `approved_day`
    - Files: `apps/worker/migrations/0004_tombstones.sql`, `apps/worker/test/migrations.test.ts`
    - _Requirements: 8.1_
  - [x] 6.2 Tombstone repo and India day
    - Test first: insert, approve, reject, paged list with cursor, pending cleanup; rows reparsed and
      bad rows skipped by id; `indiaDay` around 18:30 UTC
    - Files: `apps/worker/src/graveyard/{repo,day}.ts`, `apps/worker/test/graveyard/repo.test.ts`
    - _Requirements: 8.1, 8.4, 10.1_
  - [x] 6.3 Admin secret and check
    - Test first: `checkAdmin` ok, unauthorized, unconfigured; add `GRAVEYARD_ADMIN_TOKEN` to
      `SECRET_NAMES`, `.dev.vars.example` and `Env`; run `pnpm --filter @keen/worker run types` and
      commit `worker-configuration.d.ts`; add it to the tech steering secrets list (owner approves)
    - Files: `apps/worker/src/graveyard/admin-auth.ts`, `scripts/lib/keychain.mjs`,
      `apps/worker/.dev.vars.example`, `apps/worker/worker-configuration.d.ts`,
      `.kiro/steering/tech.md`, `apps/worker/test/graveyard/admin-auth.test.ts`
    - _Requirements: 9.1, 9.2_
  - [x] 6.4 Graveyard routes
    - Test first: submit needs a station-role token, 400 on any schema failure or day out of range,
      429 at 1 per session and 5 per day; public list approved only with cache header; admin 401,
      503, 429 at 60/hour; properties P43 (route part, generated bodies) and P44 (interleavings and
      token mutations); no body or token in logs
    - Files: `apps/worker/src/routes/graveyard.ts`, `apps/worker/src/limits/policy.ts`,
      `apps/worker/src/app.ts`, `apps/worker/test/routes/graveyard.prop.test.ts`
    - _Requirements: 8.2, 8.3, 9.1, 9.2, 10.1_
  - [x] 6.5 Daily cleanup
    - Test first: pending rows older than 30 days deleted, approved rows kept
    - Files: `apps/worker/src/limits/cleanup.ts`, `apps/worker/test/limits/cleanup.test.ts`
    - _Requirements: 8.4_

- [ ] 7. Graveyard web and CLI
  - [x] 7.1 Bury offer
    - Test first: offered only at stage ≥ 3 after Stop listening or a Replay end; summary built before
      memory is cleared and dropped after 10 minutes; family editable; preview equals the public card;
      sent, pending and failed states; the request body equals the previewed tombstone
    - Files: `apps/web/src/graveyard/{client,useBury}.ts`, `apps/web/src/graveyard/ui/BuryOffer.tsx`, tests
    - _Requirements: 7.1–7.4_
  - [x] 7.2 Tombstone card and `/graveyard`
    - Test first: card renders keys in the viewer's language, five lamps with trail order as text,
      "From a Replay" label, day in mono; paging, empty state, retry; axe clean at 360 px
    - Files: `apps/web/src/graveyard/ui/{Tombstone,GraveyardPage}.tsx`, `apps/web/src/index.css`, tests
    - _Requirements: 10.2, 10.3_
  - [x] 7.3 Owner CLI
    - Test first with injected `fetch`, `readSecret` and output: list, approve, reject, `--url`;
      missing secret names `keen.GRAVEYARD_ADMIN_TOKEN` and exits 1; prints no secret or URL with a
      token; add `"graveyard"` to root `package.json`
    - Files: `scripts/graveyard.mjs`, `scripts/lib/graveyard-cli.mjs`,
      `scripts/test/graveyard-cli.test.mjs`, `package.json`
    - _Requirements: 9.3_
  - [x] 7.4 Graveyard E2E (Playwright + axe)
    - Replay to stage 5, bury, approve through the route with a test token, card on `/graveyard`
    - Files: `tests/e2e/graveyard.spec.ts`
    - _Requirements: 7.3, 9.1, 10.2_
  - [ ] 7.5 Production setup (owner)
    - Create `keen.GRAVEYARD_ADMIN_TOKEN` (random 32-byte hex, never printed), `pnpm secrets:check`,
      `pnpm secrets:push`, `pnpm --filter @keen/worker run db:migrate:remote`, `pnpm deploy`; approve
      one tombstone with the CLI; log without values in docs/KIRO_LOG.md
    - _Requirements: 8.1, 9.3_

- [~] 8. Telegram taar from Replay (dropped per D52: a practice call must never alarm a real family)
  - Needs an owner decision and a switchboard change: a demo session that names a station so its
    Telegram guardians load, and the practice key `taar.telegram.replay`. Test first: off by default,
    confirmation required, practice text only, never without a station credential
  - Files: `apps/web/src/replay/ui/ReplayTelegram.tsx`, switchboard files agreed with that lane
  - _Requirements: 5.3_

- [ ] 9. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm check-locales`, `pnpm validate-demo`,
    `pnpm secret-scan`, `pnpm build` pass; coverage ≥ 80% for `apps/web/src/{replay,graveyard}`,
    `apps/worker/src/graveyard` and `packages/engine/src/{demo,graveyard}`.

- [x] 10. (Optional, Should) Rehearsal-lite
  - [x] 10.1 Score
    - Test first: examples; property P20 (range, appending safe, replacing risky with safe)
    - Files: `apps/web/src/rehearsal/{score.ts,rehearsal-weights.json}`, `apps/web/src/rehearsal/score.prop.test.ts`
    - _Requirements: 11.3_
  - [x] 10.2 Ghost list from train
    - Test first: `scripts/build-ghosts.mjs` reads only `data/train/`, keeps `review: "done"` scam
      scripts, one default per language, writes `ghosts.json`; the validator fails on a non-train id
    - Files: `scripts/build-ghosts.mjs`, `scripts/test/build-ghosts.test.mjs`,
      `apps/web/src/rehearsal/{ghosts.json,ghosts.ts}`
    - _Requirements: 11.1_
  - [x] 10.3 Rehearsal page
    - Test first: label, ghost by most-buried family or default offline, three cards after each
      stage-marked caller turn, Hang up ends it, kind feedback; no session, analyze or taar requests
    - Files: `apps/web/src/rehearsal/RehearsalPage.tsx`, test; `apps/web/src/App.tsx` route
    - _Requirements: 11.1, 11.2, 11.4_
