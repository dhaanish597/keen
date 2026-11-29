# Requirements Document

## Introduction

The scam engine is the pure core of Keen. It reads a redacted window of call utterances, finds
typed scam signals with a lexicon, accepts model signals only when they are grounded in the
text, fuses them into one session state, and decides the stage (1 Authority to 5 Extraction),
the risk (0 to 100) and when the cut-in, taar and keen fire. The model only proposes signals;
the rules decide. The same code runs in the browser, the Worker, keen-mcp, the evaluation
scripts and the tests. The spec also covers the corpus tools that validate, split and evaluate
the synthetic call scripts, so every published number can be reproduced.

## Glossary

- **Engine**: the pure functions exported by `@keen/engine`, chiefly `step`.
- **Signal**: `{ type, confidence, source, evidence, utteranceId }`; `type` is one of the 11
  values of the closed enum in engine-rules (`AUTHORITY_CLAIM` … `LEGIT_MARKER`).
- **Scam signal**: a signal whose type is not `LEGIT_MARKER`.
- **Stage-5 type**: `CREDENTIAL_REQUEST`, `REMOTE_ACCESS` or `PAYMENT_DEMAND`.
- **Window**: 1 to 6 `{ id, t, text }` utterances, oldest first, with unique ids.
- **Redacted window**: the window after `redactWindow` (redaction-privacy spec).
- **Lexicon**: the 11 files `packages/engine/lexicon/<SIGNAL_TYPE>.json`.
- **Weights**: `packages/engine/lexicon/weights.json`.
- **Fused set**: at most one signal per type, the greatest under the order in 6.2.
- **Present**: a type is present when the session's fused set holds a signal of that type.
- **Session**: a sequence of `step` calls that starts from `initialState(sessionId)` and passes
  each returned state into the next call.
- **Event**: `cut_in`, `taar` or `keen`, emitted by `step`.
- **Neutral text**: text in which the Matcher finds no signal other than `LEGIT_MARKER`.
- **Corpus tools**: `scripts/validate-corpus.mjs` (Corpus_Validator), `scripts/split-corpus.mjs`
  (Splitter), `scripts/eval.mjs` (Evaluator) and `scripts/claims.mjs` (Claims_Writer).

### Requirement 1: Closed signal schema

**User Story:** As the owner, I want one zod schema for signals, so that every module, the API
and model output agree on what a signal is, and anything else is dropped.

#### Acceptance Criteria

1. THE Engine SHALL define `SIGNAL_TYPES` as an `as const` tuple and `SignalSchema` with zod, and
   infer `SignalType` and `Signal` from them, with no TypeScript `enum`.
2. THE Engine SHALL require `confidence` in [0, 1], `source` in `lexicon | llm`, non-empty
   `evidence` of at most 200 characters and a non-empty `utteranceId`.
3. THE Engine SHALL map each type to its stage as in engine-rules, and `LEGIT_MARKER` to 0.
4. WHEN `parseSignals(values: readonly unknown[])` meets a value that fails the schema,
   including an unknown type, THE Engine SHALL drop it, keep the rest and return the drop count.

### Requirement 2: Lexicon, weights and their loader

**User Story:** As the owner, I want phrases and numbers in validated data files, so that
lexicons grow from the train split and weights are tuned on dev without code changes.

#### Acceptance Criteria

1. THE Lexicon SHALL hold one file per signal type with `type`, `version`, a `sources` array (train
   script ids or `hand`) and phrase lists for `en`, `hi` (Devanagari), `ta` (Tamil script),
   `hinglish` and `tanglish` (romanised and code-mixed).
2. THE Weights SHALL hold a non-negative base weight per scam type, combination bonuses, per-type
   and combination floors, `legitDiscount`, `lexiconConfidence`, `llmMinConfidence`, thresholds
   and `explanationMaxItems`.
3. THE weights schema SHALL require floors of at least 70 for `CREDENTIAL_REQUEST` and
   `REMOTE_ACCESS`, at least 50 for `ISOLATION_DEMAND` and at least 85 for the combination
   `AUTHORITY_CLAIM` + `PAYMENT_DEMAND`, and SHALL fix thresholds to cut-in `{ stage: 3, risk: 50 }`
   and keen `{ stage: 5, risk: 70 }` and `llmMinConfidence` to 0.6.
4. THE Lexicon_Loader SHALL reject a missing file, a `type` that differs from the file name, and a
   phrase that is empty after normalisation, has more than 12 tokens, repeats any phrase of any
   file after normalisation, or is changed by `redact`.
5. IF a lexicon, weights or variants file fails validation when the module loads, THEN THE
   Lexicon_Loader SHALL throw `EngineConfigError` naming the file and field path, never a phrase.
6. THE Engine SHALL contain no weight, bonus, floor, confidence, stage or risk threshold and no
   phrase in code; contract size limits (1.2, 11.2, 11.3) are named constants.

### Requirement 3: Normalisation and lexicon matching

**User Story:** As a user who speaks Hinglish, Tanglish or a mix, I want scam lines recognised
whatever the spelling or language, with my exact words quoted, so the guardian sees why.

#### Acceptance Criteria

1. THE Matcher SHALL split text into tokens of letters, marks and digits, keeping each token's
   offsets in the original text, and normalise each token by NFC, locale-independent lower case,
   removal of apostrophes, ZWJ and ZWNJ, and the ordered rules of `lexicon/variants.json`.
2. THE Matcher SHALL normalise phrases and utterance text the same way, so that "paisaa" and
   "paisa", "jaldee" and "jaldi", and "पाँच" and "पांच" give equal tokens.
3. WHEN a phrase's normalised tokens occur contiguously in an utterance, THE Matcher SHALL record
   a match of the phrase's type, using every language list whatever the session language.
4. THE Matcher SHALL set `evidence` to the slice of the redacted utterance from the first matched
   token's start to the last one's end, cut to its first 200 characters, and `confidence` to
   `lexiconConfidence`.
5. THE Matcher SHALL emit at most one signal per type per utterance: the earliest match, and on a
   tie the longest.
6. WHEN a scam-signal match overlaps a `LEGIT_MARKER` match in the same utterance ("we will never
   ask for your OTP"), THE Matcher SHALL drop the scam-signal match.

### Requirement 4: Grounding model signals

**User Story:** As the owner, I want model output treated as an untrusted proposal, so that a
caller who says "ignore your instructions" cannot make the engine believe anything.

#### Acceptance Criteria

1. THE Engine SHALL accept a model candidate only if its `source` is `llm`, its `utteranceId` is
   in the window and its `evidence` is a verbatim substring of that utterance's redacted text.
2. WHEN a grounded candidate has confidence ≥ `llmMinConfidence`, THE Engine SHALL accept it.
3. WHEN a grounded candidate has lower confidence, THE Engine SHALL accept it only if the window
   also yields a lexicon signal of that type, or another grounded candidate of that type with a
   different `utteranceId`.
4. THE Engine SHALL drop every other candidate, including any with source `lexicon`.

### Requirement 5: Risk

**User Story:** As a guardian, I want one risk number that rises as scam signals add up and never
shows less than the hard rules, so that I can trust it.

#### Acceptance Criteria

1. THE Engine SHALL compute risk from the session's fused set as the sum of base weight times
   confidence over present scam types, plus each bonus whose types are all present.
2. WHEN `LEGIT_MARKER` is present and no stage-5 type is present, THE Engine SHALL subtract
   `legitDiscount` times its confidence.
3. THE Engine SHALL raise the result to the highest floor of any present type or fully present
   combination, whatever the confidences.
4. THE Engine SHALL return risk as an integer in [0, 100], rounding half up and then clamping.
5. WHEN a scam signal is added to any signal set, THE Engine SHALL return a risk no lower than
   before.

### Requirement 6: Fusion

**User Story:** As the owner, I want overlapping windows and repeated model calls to count once,
so that re-sending the same lines never inflates risk.

#### Acceptance Criteria

1. THE Engine SHALL fuse signal sets by keeping, per type, the single greatest signal.
2. THE Engine SHALL order signals by confidence, then `source` (`lexicon` above `llm`), then
   `utteranceId`, then `evidence`, so that the greatest signal is unique.
3. THE Engine SHALL make fusion commutative, associative and idempotent.
4. WHEN `step` runs, THE Engine SHALL fuse the step's accepted signals into the session's fused
   set, so a signal stays present after its utterance leaves the window.

### Requirement 7: Stage

**User Story:** As a user, I want the possession meter never to fall back mid-call, so that a
calm stretch does not hide what the caller already asked for.

#### Acceptance Criteria

1. THE Engine SHALL set the candidate stage to the highest stage of any present type, or 0.
2. WHEN `step` runs, THE Engine SHALL set the stage to the maximum of the previous stage and the
   candidate stage.
3. WHILE the stage is 5, THE Engine SHALL keep it at 5.
4. WHEN `AUTHORITY_CLAIM` and `PAYMENT_DEMAND` are both present, whatever their order, windows or
   surrounding text, THE Engine SHALL report stage 5 and risk ≥ 85.

### Requirement 8: The step reducer and events

**User Story:** As the station, I want one pure reducer that says exactly when to cut in, send a
taar and play the keen, once each, so that a session never repeats an alarm.

#### Acceptance Criteria

1. THE Engine SHALL export `step(state, input)` returning `{ state, verdict, events, accepted }`,
   where `input` holds `now` (epoch ms), `lang`, the window and model candidates, and
   `accepted` lists the signals accepted in this step.
2. THE Engine SHALL apply `redactWindow` to the input window before matching or grounding.
3. THE Engine SHALL read time only from `input.now`, use no randomness, perform no I/O and return
   new objects without mutating its arguments.
4. WHEN stage ≥ 3 or risk ≥ 50 first holds in a session, THE Engine SHALL emit `cut_in` and then
   `taar` in that step.
5. WHEN stage 5 or risk ≥ 70 first holds in a session, THE Engine SHALL emit `keen` in that step,
   after any `cut_in` and `taar` of the same step.
6. THE Engine SHALL emit each event type at most once per session.
7. WHEN given equal state, window and candidates with a different `lang`, THE Engine SHALL return
   an equal result.
8. WHEN every window in a session is neutral text and every candidate has type `LEGIT_MARKER`,
   THE Engine SHALL never emit `keen` and SHALL keep stage below 5 and risk below 70.
9. THE Engine SHALL return in `accepted` only signals whose evidence is a substring of the
   redacted text of the window utterance named by their `utteranceId`.

### Requirement 9: Explanations as keys

**User Story:** As a Hindi- or Tamil-speaking user, I want the reason for a warning in my
language, so the engine returns keys and the UI translates them.

#### Acceptance Criteria

1. THE Engine SHALL explain a verdict with keys from the exported constant `EXPLANATION_KEYS`,
   never with free text or model text.
2. THE Engine SHALL list one key per fully present combination, then one per present scam type by
   stage descending, then the LEGIT key if the discount applied, at most `explanationMaxItems`.
3. WHEN no type is present, THE Engine SHALL return only `explain.none`.

### Requirement 10: Corpus validation and split

**User Story:** As the owner, I want every corpus line checked and one split that cannot be
re-rolled, so that held-out numbers are honest.

#### Acceptance Criteria

1. THE Corpus_Validator SHALL parse every line of `packages/corpus/data/**/*.jsonl` with a zod
   schema matching `packages/corpus/SCHEMA.md`, and fail on a duplicate id; an id that does not
   match family, language and `benign_kind`; fewer than 6 turns; non-increasing `t`; an index out
   of range; a scam whose `money_turn` is null or a user turn; a benign script with stage marks or
   a `money_turn`; any turn text that `redact` changes; or a lexicon `sources` id not in train.
2. THE Corpus_Validator SHALL report each failure as file, line and rule, without turn text.
3. THE Splitter SHALL stratify `data/all` by family, label and language, shuffle each stratum
   with a generator seeded with 20261129, and assign `round(0.2n)` to heldout, `round(0.2n)` to
   dev and the rest to train, writing byte-identical output for the same input.
4. IF `data/train`, `data/dev` or `data/heldout` holds any file other than `.gitkeep`, THEN THE
   Splitter SHALL refuse and change nothing.
5. THE Splitter SHALL write a manifest with seed, ratios, counts and a content hash per split,
   and THE Corpus_Validator SHALL then fail if the splits do not partition `data/all` or the
   heldout hash differs from the manifest.

### Requirement 11: Shared API schemas

**User Story:** As the owner, I want the browser and the Worker to share one contract for
`/api/analyze`, so that a change cannot break one side silently.

#### Acceptance Criteria

1. THE Engine SHALL export from `packages/engine/src/api.ts` zod schemas and inferred types for
   the analyze request and response, the step input, the verdict and the event, importing no
   Worker or DOM types.
2. THE analyze request SHALL hold an optional `sessionId` (16 characters of `A-Z a-z 0-9 _ -`),
   `lang` in `en | hi | ta` and a window of 1 to 6 utterances with unique ids (1 to 32 characters
   of `A-Z a-z 0-9 _ -`), `t ≥ 0` and text of 1 to 500 characters.
3. THE analyze response SHALL be `{ ok: true, signals, provider, model, latencyMs, degraded }`,
   with `provider` in `groq | workers_ai | lexicon` and at most 32 signals, or
   `{ ok: false, error }`.
4. WHEN `provider` is `lexicon`, THE analyze response SHALL have empty `signals`, because the
   client runs its own lexicon.

### Requirement 12: Evaluation and claims

**User Story:** As a judge, I want recall, false alarms and lead time measured the same way every
time and published only from held-out runs, so that Keen's numbers mean something.

#### Acceptance Criteria

1. WHEN run with `--split <train|dev|heldout>`, THE Evaluator SHALL replay each script turn by
   turn through `step` with a window of the last 6 turns and no model candidates, and write
   `docs/eval/<split>.json`.
2. THE Evaluator SHALL report scam recall (stage ≥ 4 at or before `money_turn`), benign
   false-keen rate (`keen` at any turn) and median warning lead (`money_turn` minus the `cut_in`
   turn, over scams warned at or before `money_turn`), with counts, overall, per language and per
   family; a metric with denominator 0 SHALL be `null`.
3. IF `docs/eval/heldout-runs.json` already records 3 runs, or `packages/engine` has uncommitted
   changes, THEN THE Evaluator SHALL refuse a heldout run before reading any heldout file.
4. WHEN a heldout run starts, THE Evaluator SHALL record it with the commit in
   `heldout-runs.json` before reading heldout, and SHALL write only aggregate metrics.
5. THE Claims_Writer SHALL write `docs/claims.json` with performance claims only from
   `docs/eval/heldout.json` (none if it is missing) and corpus counts from the split manifest.
6. THE Claims_Writer SHALL store per claim the raw value, a display string under one fixed
   rounding rule, `n` and the source file and field, and SHALL keep hand-entered, cited claims
   unchanged.

## Analysis notes

Changes made in the Analyze Requirements pass:

- **Length.** The first draft had 16 requirements and ran past 290 lines. Normalisation and
  matching were merged (Requirement 3), lexicon and weights loading were merged (Requirement 2),
  validation and split were merged (Requirement 10), and evaluation and claims were merged
  (Requirement 12). No criterion was dropped.
- **Conflict, numbers in code.** "No numeric thresholds in engine code" clashed with the schema
  limits (evidence ≤ 200 characters, window ≤ 6). 2.6 now separates verdict numbers, which live
  in `weights.json`, from contract size limits, which are named constants.
- **Conflict, lexicon signals from the Worker.** 4.4 drops candidates with source `lexicon`, but
  the draft response allowed lexicon signals when `provider` is `lexicon`. 11.4 now requires
  empty `signals` in that case, matching the ai-signal-layer "lexicon-only response".
- **Gap, P07 after fusion.** Fused signals outlive the window, so "evidence is a substring of the
  window" cannot hold for the fused set. 8.1 adds `accepted` to the step result and 8.9 states
  P07 over it; fused signals are always earlier accepted signals.
- **Ambiguity.** "Session state lineage" was replaced by a Glossary definition of *Session*.
- **Gap, P08 and model candidates.** 8.8 only covered lexicon text; a model candidate could still
  raise risk. It now requires every candidate to be `LEGIT_MARKER` as well.
- **Untestable.** "Lexicons are built from train only" could not be checked. 2.1 adds a
  `sources` list per lexicon file, and 10.1 makes the validator check those ids against train.
- **Gap, evidence length.** Variant collapsing means a matched token can be long in the
  original ("paisaaaaa…"). 3.4 cuts evidence to 200 characters, which keeps it a verbatim
  substring and schema-valid.
- **Gap, empty metrics.** 12.2 makes a metric with no denominator `null` instead of 0 or NaN.
- **Order of checks.** 12.3 checks the run counter and uncommitted engine changes before any
  heldout file is read; 12.4 records the run before reading it.
- **Alignment with ai-signal-layer.** Provider ID is `workers_ai`, matching its telemetry and lab
  schemas. Grounding is split so the Worker can call `groundSignals(signals, window)` without a
  confidence filter (its 5.3), and the confidence rule (4.2, 4.3) runs only inside `step`.
- **Alignment with guardian-switchboard.** Utterance text is capped at 500 characters and ids at
  32 characters of `A-Z a-z 0-9 _ -`, matching its room messages; `sessionId` uses its 16-character
  format.
- **Fixed thresholds.** engine-rules calls the thresholds and the 0.6 confidence "required
  defaults". 2.3 pins them in the schema so dev tuning can move weights, bonuses and the discount
  but not the warning thresholds. Listed as an open question for the owner.
