# Implementation Plan

Each sub-task is one commit, written test first (RED, then GREEN). Commit messages follow
`feat(engine): T<n.m> <summary> [scam-engine]`, `test(engine): …` for property-only tasks and
`feat(corpus): …` or `chore(corpus): …` for the scripts and data. Before each commit run
`pnpm --filter @keen/engine test`, `pnpm typecheck` and `pnpm check-size`.

Depends on redaction-privacy tasks 1 to 5 (`redact`, `redactWindow`, `EngineConfigError`).
Corpus content (the scripts in `packages/corpus/data/all/`) is drafted outside this spec;
task 11.6 waits for it.

- [x] 1. Signal schema
  - [x] 1.1 Signal types, schema and stage map
    - Test first: `packages/engine/test/engine/signals.test.ts` (11 types, confidence bounds,
      empty and 201-character evidence rejected, `STAGE_OF` matches the engine-rules table)
    - Implement: `packages/engine/src/signals.ts`
    - _Requirements: 1.1, 1.2, 1.3_
  - [x] 1.2 `parseSignals` drops invalid values
    - Test first: extend `signals.test.ts` (unknown type, missing field, extra field, mixed list
      keeps the valid ones and counts the dropped)
    - Implement: `packages/engine/src/signals.ts`
    - _Requirements: 1.4_

- [x] 2. Configuration data and loader
  - [x] 2.1 Weights schema and starting weights
    - Test first: `packages/engine/test/engine/weights.test.ts` (bundled file parses; credential
      floor 69, isolation floor 49, authority_payment floor 84 or missing, threshold 3→4,
      `llmMinConfidence` 0.5 each fail)
    - Implement: `packages/engine/src/config/weights-schema.ts`, `packages/engine/lexicon/weights.json`
    - _Requirements: 2.2, 2.3, 2.6_
  - [x] 2.2 Lexicon and variants schemas
    - Test first: `packages/engine/test/engine/lexicon-schema.test.ts` (missing language list,
      extra field, empty `sources`, bad source id)
    - Implement: `packages/engine/src/config/lexicon-schema.ts`, `packages/engine/lexicon/variants.json`
    - _Requirements: 2.1_
  - [x] 2.3 `compileConfig` and the bundled config
    - Test first: `packages/engine/test/engine/load.test.ts` (type/file mismatch, duplicate
      phrase across files, 13-token phrase, phrase containing a 6-digit run, each throws
      `EngineConfigError` with file and path and without the phrase)
    - Implement: `packages/engine/src/config/load.ts`; add the 11 `lexicon/<SIGNAL_TYPE>.json`
      files with a few hand-written English phrases each and `"sources": ["hand"]`
    - _Requirements: 2.1, 2.4, 2.5_

- [x] 3. Normalisation
  - [x] 3.1 Tokenizer and token normalisation
    - Test first: `packages/engine/test/engine/normalize.test.ts` (offsets map back to the
      original; "paisaa"/"paisa", "jaldee"/"jaldi", "पाँच"/"पांच", nukta, ZWJ/ZWNJ, apostrophes,
      non-NFC input, `[NUM]` → `num`)
    - Implement: `packages/engine/src/normalize.ts`
    - _Requirements: 3.1, 3.2_

- [x] 4. Lexicon matcher
  - [x] 4.1 Phrase matching and evidence
    - Test first: `packages/engine/test/engine/matcher.test.ts` with
      `packages/engine/test/engine/fixtures/lexicon.ts` (match in every language list whatever
      `lang`; earliest then longest; evidence is a verbatim slice; 200-character cut)
    - Implement: `packages/engine/src/matcher.ts`
    - _Requirements: 3.3, 3.4, 3.5_
  - [x] 4.2 LEGIT overlap suppression
    - Test first: extend `matcher.test.ts` ("we will never ask for your OTP" gives only
      `LEGIT_MARKER`; "we never ask for OTP but read me the OTP now" keeps one credential match)
    - Implement: `packages/engine/src/matcher.ts`
    - _Requirements: 3.6_

- [x] 5. Grounding
  - [x] 5.1 `groundSignals`
    - Test first: `packages/engine/test/engine/grounding.test.ts` (unknown utterance id, evidence
      not a substring, evidence that quotes `&lt;`, `source: "lexicon"`, each dropped)
    - Implement: `packages/engine/src/grounding.ts`
    - _Requirements: 4.1, 4.4_
  - [x] 5.2 `confirmSignals`
    - Test first: extend `grounding.test.ts` (0.6 kept; 0.59 dropped alone, kept with a lexicon
      hit, kept with a second grounded candidate from another utterance, dropped with a second
      from the same utterance)
    - Implement: `packages/engine/src/grounding.ts`
    - _Requirements: 4.2, 4.3_

- [x] 6. Fusion
  - [x] 6.1 Total order and `fuse`
    - Test first: `packages/engine/test/engine/fusion.test.ts` (ties on confidence resolved by
      source, then id, then evidence; key order fixed)
    - Implement: `packages/engine/src/fusion.ts`; add the signal generators to
      `packages/engine/test/engine/arbitraries.ts`
    - _Requirements: 6.1, 6.2_
  - [x] 6.2 Property P05: fusion is commutative
    - `packages/engine/test/engine/p05-fusion-commutative.test.ts`, test name `P05 · R6.3 …`
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 6.3 Property P06 (sets): fusion is idempotent
    - `packages/engine/test/engine/p06-fusion-idempotent.test.ts`, test name `P06 · R6.3 …`
    - _Requirements: 6.3_
  - [x] 6.4 Property P23: fusion is associative
    - `packages/engine/test/engine/p23-fusion-associative.test.ts`, test name `P23 · R6.3 …`
    - _Requirements: 6.3_

- [x] 7. Risk and stage
  - [x] 7.1 `computeRisk`
    - Test first: `packages/engine/test/engine/risk.test.ts` (credential alone ≥ 70; isolation
      alone ≥ 50; LEGIT discount applied without stage-5 and ignored with one; floors apply at
      confidence 0.1; rounding half up)
    - Implement: `packages/engine/src/risk.ts`; add the `weights` generator to `arbitraries.ts`
    - _Requirements: 5.1, 5.2, 5.3, 5.4_
  - [x] 7.2 Property P01: risk is an integer in [0, 100]
    - `packages/engine/test/engine/p01-risk-range.test.ts`, test name `P01 · R5.4 …`
    - _Requirements: 5.4, 2.2_
  - [x] 7.3 Property P02: adding a scam signal never lowers risk
    - `packages/engine/test/engine/p02-risk-monotone.test.ts`, test name `P02 · R5.5 …`
    - _Requirements: 5.1, 5.2, 5.3, 5.5_
  - [x] 7.4 Candidate stage and `nextStage`
    - Test first: `packages/engine/test/engine/stage.test.ts` (one case per stage; LEGIT only → 0;
      previous 4 with candidate 2 → 4)
    - Implement: `packages/engine/src/stage.ts`
    - _Requirements: 7.1, 7.2, 7.3_

- [x] 8. Explanations
  - [x] 8.1 `EXPLANATION_KEYS` and `explain`
    - Test first: `packages/engine/test/engine/explain.test.ts` (combination first, then stage
      descending, LEGIT last only when discounted, cap at `explanationMaxItems`, `explain.none`)
    - Implement: `packages/engine/src/explain.ts`
    - _Requirements: 9.1, 9.2, 9.3_

- [ ] 9. Shared API schemas
  - [ ] 9.1 `api.ts`
    - Test first: `packages/engine/test/engine/api.test.ts` (7 utterances, duplicate ids,
      501-character text, bad session id, `workers-ai` spelling, lexicon provider with signals,
      each rejected; a lexicon-only response accepted)
    - Implement: `packages/engine/src/api.ts`
    - _Requirements: 11.1, 11.2, 11.3, 11.4_

- [ ] 10. The step reducer
  - [ ] 10.1 `initialState` and `step`
    - Test first: `packages/engine/test/engine/step.test.ts` (window re-redacted before matching;
      authority and payment three windows apart give `cut_in`, `taar`, `keen` in order; a
      restored state does not re-fire; inputs are not mutated; event ids are `<sessionId>-<type>`)
    - Implement: `packages/engine/src/step.ts`; export the public surface from `src/index.ts`
      and add the `window`, `candidates` and `session` generators to `arbitraries.ts`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 6.4_
  - [ ] 10.2 Property P04: stage never goes down; stage 5 is absorbing
    - `packages/engine/test/engine/p04-stage-monotone.test.ts`, test name `P04 · R7.2 …`, 300 runs
    - _Requirements: 7.1, 7.2, 7.3_
  - [ ] 10.3 Property P03: authority plus payment means stage 5 and risk ≥ 85
    - `packages/engine/test/engine/p03-authority-payment.test.ts`, test name `P03 · R7.4 …`,
      300 runs, set-level and session-level cases
    - _Requirements: 7.4, 2.3, 5.3_
  - [ ] 10.4 Property P07: accepted evidence is grounded in the redacted window
    - `packages/engine/test/engine/p07-grounding.test.ts`, test name `P07 · R8.9 …`, 300 runs
    - _Requirements: 8.9, 8.2, 3.4, 4.1, 4.4_
  - [ ] 10.5 Property P22: each threshold event fires at most once per session
    - `packages/engine/test/engine/p22-events-once.test.ts`, test name `P22 · R8.6 …`, 300 runs
    - _Requirements: 8.4, 8.5, 8.6_
  - [ ] 10.6 Property P08: legitimate and neutral talk never reaches the keen
    - `packages/engine/test/engine/p08-legit-neutral.test.ts`, test name `P08 · R8.8 …`
    - _Requirements: 8.8, 3.6, 5.2_
  - [ ] 10.7 Property P09: verdicts do not depend on `lang`
    - `packages/engine/test/engine/p09-language-invariance.test.ts`, test name `P09 · R8.7 …`
    - _Requirements: 8.7, 3.3_
  - [ ] 10.8 Property P06 (sessions): a repeated step returns the same verdict
    - Extend `p06-fusion-idempotent.test.ts` with the step-level case
    - _Requirements: 6.3, 6.4_
  - [ ] 10.9 Purity guard
    - Test first: `packages/engine/test/engine/purity.test.ts` (no `Date.now`, `Math.random`,
      `fetch`, `console.`, `node:` import or `packages/corpus` import under `src/`; no numeric
      literal other than 0, 0.5, 1 and 100 in `risk.ts` and `step.ts`)
    - _Requirements: 2.6, 8.3_

- [ ] 11. Corpus validation and split
  - [x] 11.1 Script test setup
    - Add `zod@4.6.7` and `vitest@4.1.12` to the root devDependencies, a root `test:scripts`
      script (`vitest run --dir scripts/test`) chained into `pnpm test`, and `validate-corpus`
    - _Requirements: 10.1_
  - [x] 11.2 Corpus schema and validation rules
    - Test first: `scripts/test/validate-corpus.test.mjs` (one fixture per rule in 10.1; a
      failure message contains file, line and rule and no turn text)
    - Implement: `scripts/lib/corpus-schema.mjs`, `scripts/lib/corpus-io.mjs`,
      `scripts/validate-corpus.mjs`; add `pnpm validate-corpus` to `.github/workflows/ci.yml`
    - _Requirements: 10.1, 10.2_
  - [x] 11.3 Deterministic split
    - Test first: `scripts/test/split.test.mjs` (same input twice gives identical output; output
      partitions the input; strata of 1, 2, 3 and 10 scripts give the documented counts; any
      non-`.gitkeep` file in a split directory makes the CLI refuse with exit 2 and write nothing)
    - Implement: `scripts/lib/split.mjs`, `scripts/split-corpus.mjs` (with `--dry-run`)
    - _Requirements: 10.3, 10.4, 10.5_
  - [x] 11.4 Manifest checks in the validator
    - Test first: extend `validate-corpus.test.mjs` (missing script, extra script, edited heldout
      line)
    - Implement: `scripts/validate-corpus.mjs`
    - _Requirements: 10.1, 10.5_
  - [x] 11.5 Lexicon source check
    - Test first: extend `validate-corpus.test.mjs` (a `sources` id from dev fails; `hand` passes)
    - Implement: `scripts/validate-corpus.mjs`
    - _Requirements: 2.1, 10.1_
  - [x] 11.6 Run the split once (owner)
    - Gate: `pnpm validate-corpus` passes on the complete `data/all/`
    - Run `node scripts/split-corpus.mjs`; commit `data/{train,dev,heldout}/` and
      `data/split-manifest.json` as `chore(corpus): T11.6 split seed 20261129 [scam-engine]`
    - _Requirements: 10.3, 10.5_

- [ ] 12. Lexicons from train
  - [ ] 12.1 Author the phrase lists
    - Draft phrases for all 11 types and 5 language lists from `data/train/` only, citing the
      script ids in `sources`; Hindi and Tamil lists stay with the owner for review
    - Files: `packages/engine/lexicon/<SIGNAL_TYPE>.json`
    - _Requirements: 2.1, 2.4, 3.3_
  - [ ] 12.2 Properties on the bundled lexicon
    - Add bundled-lexicon cases to the P07 and P08 test files
    - _Requirements: 8.8, 8.9_

- [ ] 13. Evaluation
  - [ ] 13.1 Simulation and metrics
    - Test first: `scripts/test/eval-metrics.test.mjs` (recall counts stage 4 at `money_turn`
      and not after; lead over warned scams only; null for 0 denominators; median of an even
      count; per-language and per-family groups)
    - Implement: `scripts/lib/eval-metrics.mjs`
    - _Requirements: 12.1, 12.2_
  - [ ] 13.2 `eval.mjs` and the heldout guard
    - Test first: `scripts/test/eval-cli.test.mjs` (4th heldout run refused before any heldout
      read; dirty `packages/engine` refused; run recorded before the read; heldout output has no
      per-script records)
    - Implement: `scripts/eval.mjs`, `docs/eval/heldout-runs.json` (`runs: []`)
    - _Requirements: 12.1, 12.3, 12.4_
  - [ ] 13.3 Tune weights on dev
    - Run `node scripts/eval.mjs --split dev`; adjust `weights.json` and lexicons; commit each
      round with the dev numbers in the message and a line in `docs/DECISIONS.md`
    - _Requirements: 2.2, 12.1, 12.2_

- [ ] 14. Claims
  - [ ] 14.1 Claims writer
    - Test first: `scripts/test/claims.test.mjs` (no heldout file → no performance claims; manual
      cited claims kept byte-identical; ratio 0.8333 → `83%`, 0.835 → `84%`; lead 1.25 → `1.3`)
    - Implement: `scripts/lib/claims-build.mjs`, `scripts/claims.mjs`
    - _Requirements: 12.5, 12.6_
  - [ ] 14.2 First heldout run (owner)
    - Run `node scripts/eval.mjs --split heldout`, then `node scripts/claims.mjs`; log the run
      number and every metric in `docs/DECISIONS.md`; publish the numbers whatever they are
    - _Requirements: 12.3, 12.4, 12.5_

- [ ] 15. Decisions
  - [ ] 15.1 Record the design decisions
    - Append the proposed decisions from `design.md` to `docs/DECISIONS.md`
    - Commit as `docs: T15.1 engine decisions [scam-engine]`
    - _Requirements: 2.3, 3.6, 6.2, 6.4_
