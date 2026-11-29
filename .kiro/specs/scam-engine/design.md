# Design Document: scam-engine

## Overview

`step(state, input)` is the whole engine seen from outside. One call takes a window of up to six
utterances and any model candidates, and returns the next session state, a verdict and the
events that fired. Inside, the window is re-redacted, matched against the lexicon, model
candidates are grounded and confirmed, and the accepted signals are fused into the session's
fused set. Stage and risk are computed from that set alone, so they depend only on which signal
types are present and how confident they are, not on the language, the order or how often a
line was re-sent.

The corpus tools (`scripts/*.mjs`) replay the synthetic scripts through the same `step` to
produce `docs/eval/<split>.json`, and `docs/claims.json` is generated from the held-out result.

## Architecture

```
packages/engine/
  lexicon/<SIGNAL_TYPE>.json ×11   phrase lists (data)
  lexicon/weights.json             weights, bonuses, floors, thresholds (data)
  lexicon/variants.json            ordered spelling-variant rewrites (data)
  src/signals.ts                   SIGNAL_TYPES, SignalSchema, STAGE_OF, parseSignals
  src/config/lexicon-schema.ts     LexiconFileSchema, VariantsSchema
  src/config/weights-schema.ts     WeightsSchema, COMBINATION_IDS
  src/config/load.ts               compileConfig(raw), ENGINE_CONFIG (parsed at module load)
  src/normalize.ts                 tokenize(), normalizeToken()
  src/matcher.ts                   matchUtterance(), matchWindow()
  src/grounding.ts                 groundSignals(), confirmSignals()
  src/fusion.ts                    compareSignals(), fuse(), fuseAll()
  src/risk.ts                      computeRisk()
  src/stage.ts                     candidateStage(), nextStage()
  src/explain.ts                   EXPLANATION_KEYS, explain()
  src/step.ts                      initialState(), step()
  src/api.ts                       request/response/step-input/verdict/event/state schemas
  src/index.ts                     public exports
  test/engine/                     example + property tests, arbitraries.ts, fixtures/
scripts/
  lib/corpus-schema.mjs            ScriptSchema (zod) mirroring packages/corpus/SCHEMA.md
  lib/corpus-io.mjs                read JSONL with file/line positions, sha256 helpers
  lib/split.mjs                    mulberry32, stratify, allocate (pure)
  lib/eval-metrics.mjs             simulateScript, scoreScript, aggregate (pure)
  lib/claims-build.mjs             buildClaims, formatDisplay (pure)
  validate-corpus.mjs  split-corpus.mjs  eval.mjs  claims.mjs   CLIs (thin)
  test/*.test.mjs                  Vitest tests for scripts/lib
packages/corpus/data/split-manifest.json
docs/eval/{train,dev,heldout}.json  docs/eval/heldout-runs.json  docs/claims.json
```

Dependency direction: `signals` ← `config` ← `normalize` ← `matcher`; `signals` ← `fusion` ←
`risk`, `stage`, `explain`; `step` uses all of them plus `redactWindow`. `api.ts` imports only
`signals.ts` and `explain.ts`. Nothing in `src/` imports `packages/corpus` or Node built-ins.

## Components and Interfaces

```ts
// signals.ts
export const SIGNAL_TYPES = ["AUTHORITY_CLAIM", "ACCUSATION", "ISOLATION_DEMAND", "URGENCY_THREAT",
  "VERIFICATION_PRETEXT", "CREDENTIAL_REQUEST", "REMOTE_ACCESS", "PAYMENT_DEMAND",
  "PROMISE_OF_GAIN", "EMOTIONAL_LEVER", "LEGIT_MARKER"] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];
export type ScamType = Exclude<SignalType, "LEGIT_MARKER">;
export type Stage = 0 | 1 | 2 | 3 | 4 | 5;
export const STAGE_OF: Readonly<Record<SignalType, Stage>>;
export function parseSignals(values: readonly unknown[]): { signals: readonly Signal[]; dropped: number };

// config/load.ts
export interface EngineConfig { readonly lexicon: CompiledLexicon; readonly weights: Weights; readonly variants: Variants }
export function compileConfig(raw: RawConfig): EngineConfig;       // throws EngineConfigError
export const ENGINE_CONFIG: EngineConfig;                            // bundled JSON, compiled once

// normalize.ts
export interface Token { readonly start: number; readonly end: number; readonly norm: string }
export function tokenize(text: string, variants: Variants): readonly Token[];

// matcher.ts
export function matchUtterance(u: Utterance, config: EngineConfig): readonly Signal[];
export function matchWindow(window: readonly Utterance[], config: EngineConfig): readonly Signal[];

// grounding.ts  (groundSignals is also called by the Worker, see ai-signal-layer 5.3)
export function groundSignals(candidates: readonly Signal[], window: readonly Utterance[]): readonly Signal[];
export function confirmSignals(grounded: readonly Signal[], lexicon: readonly Signal[], weights: Weights): readonly Signal[];

// fusion.ts
export type Fused = Readonly<Partial<Record<SignalType, Signal>>>;
export function compareSignals(a: Signal, b: Signal): number;       // total order of 6.2
export function fuse(a: Fused, b: Fused): Fused;
export function fuseAll(signals: readonly Signal[]): Fused;

// risk.ts, stage.ts, explain.ts
export function computeRisk(fused: Fused, weights: Weights): number;
export function candidateStage(fused: Fused): Stage;
export function nextStage(previous: Stage, fused: Fused): Stage;
export function explain(fused: Fused, weights: Weights): readonly ExplanationKey[];

// step.ts
export function initialState(sessionId: string): SessionState;
export function step(state: SessionState, input: StepInput, config?: EngineConfig): StepResult;
export interface StepResult {
  readonly state: SessionState; readonly verdict: Verdict;
  readonly events: readonly EngineEvent[]; readonly accepted: readonly Signal[];
}
```

### Matching

`tokenize` finds `/[\p{L}\p{M}\p{N}\u200C\u200D]+(?:['’][\p{L}\p{M}\p{N}\u200C\u200D]+)*/gu`
and normalises each token: `normalize("NFC")`, `toLowerCase()`, delete `' ’ U+200C U+200D`,
then apply `variants.json` rules for the token's script in file order. `[NUM]` tokenises to
`num`, so a phrase may contain a typed token. The compiled lexicon indexes phrases by their first
normalised token. `matchUtterance` walks tokens once, collects `(type, firstTok, lastTok)`
matches, drops scam matches whose token range overlaps a `LEGIT_MARKER` range, keeps per type the
earliest (then longest), and slices evidence from the redacted text.

### Grounding and confirmation

`groundSignals` keeps candidates with `source: "llm"`, an `utteranceId` present in the window and
`window[id].text.includes(evidence)`. `confirmSignals` keeps grounded signals with
`confidence ≥ llmMinConfidence`, and lower ones only when the lexicon signals contain the same
type, or another grounded signal of that type has a different `utteranceId`. Kept signals keep
their own confidence.

### Fusion

`compareSignals` orders by `confidence`, then source rank (`lexicon` 1, `llm` 0), then
`utteranceId` and `evidence` by code-unit comparison (never `localeCompare`). `fuse` iterates
`SIGNAL_TYPES` in order and keeps the greater entry, so the result is a lattice join:
commutative, associative and idempotent, with keys always in the same order.

### Risk

```
base     = Σ over present scam types t, in SIGNAL_TYPES order: weights.base[t] × conf(t)
bonus    = Σ over combinations c with every type present: c.bonus
discount = LEGIT present ∧ no stage-5 type present ? weights.legitDiscount × conf(LEGIT) : 0
minimum  = max(0, weights.floors[t] for present t, c.floor for fully present c)
risk     = clamp(Math.floor(max(base + bonus − discount, minimum) + 0.5), 0, 100)
```

Every term added for a scam signal is ≥ 0, a stage-5 type can only remove the discount, and
`max`, rounding and clamping are monotone, which is why P02 holds. The fixed summation order
keeps floating-point results reproducible.

### Step

1. `texts = redactWindow(window.map(u => u.text))`; rebuild the window with redacted texts.
2. `lexicon = matchWindow(window', config)`.
3. `llm = confirmSignals(groundSignals(input.candidates, window'), lexicon, weights)`.
4. `accepted = [...lexicon, ...llm]`; `fused = fuse(state.fused, fuseAll(accepted))`.
5. `stage = nextStage(state.stage, fused)`; `risk = computeRisk(fused, weights)`.
6. `cutIn = stage ≥ 3 ∨ risk ≥ 50`; `keen = stage = 5 ∨ risk ≥ 70` (numbers from weights).
7. Events: `cut_in`, `taar` if `cutIn ∧ ¬fired.cut_in`; `keen` if `keen ∧ ¬fired.keen`. Each event
   is `{ type, id: "<sessionId>-<type>", at: input.now, stage, risk }`; no randomness.
8. `explanation = explain(fused, weights)`; return a new state with `fired` updated.

`input.lang` is parsed and carried but read by nothing, which P09 checks.

## Data Models

```ts
// config/lexicon-schema.ts
const Phrase = z.string().min(1).max(120);
export const LANGUAGE_LISTS = ["en", "hi", "ta", "hinglish", "tanglish"] as const;
export const LexiconFileSchema = z.object({
  type: z.enum(SIGNAL_TYPES), version: z.int().min(1),
  sources: z.array(z.union([z.literal("hand"), z.string().regex(/^[a-z_]+-[a-z_-]*[0-9]{2}$/)])).min(1),
  phrases: z.object({ en: z.array(Phrase), hi: z.array(Phrase), ta: z.array(Phrase),
                      hinglish: z.array(Phrase), tanglish: z.array(Phrase) }).strict(),
}).strict();
const Rule = z.union([z.object({ from: z.string().min(1), to: z.string() }),
                      z.object({ collapseRepeats: z.literal(true) })]);
export const VariantsSchema = z.object({ version: z.int().min(1),
  latin: z.array(Rule), devanagari: z.array(Rule), tamil: z.array(Rule) }).strict();

// config/weights-schema.ts
export const COMBINATION_IDS = ["authority_payment", "authority_isolation", "isolation_extraction"] as const;
const Points = z.number().min(0).max(100);
export const WeightsSchema = z.object({
  version: z.int().min(1),
  base: z.record(z.enum(SCAM_TYPES), Points),
  combinations: z.array(z.object({ id: z.enum(COMBINATION_IDS),
    types: z.array(z.enum(SCAM_TYPES)).min(2), bonus: Points, floor: z.int().min(0).max(100) })),
  floors: z.object({ CREDENTIAL_REQUEST: z.int().min(70).max(100),
    REMOTE_ACCESS: z.int().min(70).max(100), ISOLATION_DEMAND: z.int().min(50).max(100) })
    .catchall(z.int().min(0).max(100)),
  legitDiscount: Points,
  lexiconConfidence: z.number().gt(0).max(1),
  llmMinConfidence: z.literal(0.6),
  thresholds: z.object({ cutIn: z.object({ stage: z.literal(3), risk: z.literal(50) }),
                         keen: z.object({ stage: z.literal(5), risk: z.literal(70) }) }),
  explanationMaxItems: z.int().min(1).max(3),
}).strict().superRefine(requireAuthorityPaymentFloor85);   // combination present, floor ≥ 85
```

Starting values in `weights.json` (to be tuned on dev only): base 15 for stage 1–2 types and
`URGENCY_THREAT`, 20 for `ISOLATION_DEMAND`, 30 for stage-5 types; `authority_payment` bonus 20,
floor 85; floors 70/70/50; `legitDiscount` 20; `lexiconConfidence` 0.8; `explanationMaxItems` 3.

```ts
// api.ts (abridged)
export const ANALYZE_LIMITS = { maxWindow: 6, maxText: 500, maxSignals: 32 } as const;
export const LangSchema = z.enum(["en", "hi", "ta"]);
export const IdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
export const SessionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16}$/);
export const UtteranceSchema = z.object({ id: IdSchema, t: z.number().nonnegative(),
  text: z.string().min(1).max(ANALYZE_LIMITS.maxText) });
export const WindowSchema = z.array(UtteranceSchema).min(1).max(ANALYZE_LIMITS.maxWindow)
  .refine(uniqueIds, "utterance ids must be unique");
export const AnalyzeRequestSchema = z.object({ sessionId: SessionIdSchema.optional(),
  lang: LangSchema, window: WindowSchema }).strict();
export const ProviderSchema = z.enum(["groq", "workers_ai", "lexicon"]);
export const AnalyzeResponseSchema = z.union([
  z.object({ ok: z.literal(true), signals: z.array(SignalSchema).max(ANALYZE_LIMITS.maxSignals),
    provider: ProviderSchema, model: z.string().min(1).max(64), latencyMs: z.int().nonnegative(),
    degraded: z.boolean() }).refine((r) => r.provider !== "lexicon" || r.signals.length === 0),
  z.object({ ok: z.literal(false), error: z.string().min(1).max(200) }),
]);
export const StepInputSchema = z.object({ now: z.int().nonnegative(), lang: LangSchema,
  window: WindowSchema, candidates: z.array(z.unknown()).max(ANALYZE_LIMITS.maxSignals)
    .transform((v) => parseSignals(v).signals) });
export const EngineEventSchema = z.object({ type: z.enum(["cut_in", "taar", "keen"]),
  id: z.string(), at: z.int().nonnegative(), stage: StageSchema, risk: RiskSchema });
export const VerdictSchema = z.object({ stage: StageSchema, risk: RiskSchema, cutIn: z.boolean(),
  keen: z.boolean(), explanation: z.array(z.enum(EXPLANATION_KEYS)).min(1).max(3),
  signals: z.array(SignalSchema).max(11) });
export const SessionStateSchema = z.object({ version: z.literal(1), sessionId: z.string().min(1).max(64),
  stage: StageSchema, risk: RiskSchema, fused: FusedSchema,
  fired: z.object({ cut_in: z.boolean(), taar: z.boolean(), keen: z.boolean() }),
  updatedAt: z.int().nonnegative().nullable() });
```

`EXPLANATION_KEYS` = `explain.combo.<id>` for each combination id, `explain.signal.<type in
lower case>` for each scam type, `explain.legit` and `explain.none`. The web locale files must
contain every key (P21 in the i18n work).

Corpus files: `ScriptSchema` is a strict zod object with exactly the fields of SCHEMA.md.
`split-manifest.json` is `{ seed, ratios, source: { count, sha256 }, splits: { train | dev |
heldout: { count, sha256 } } }`, with no timestamp so a re-run is byte-identical.
`heldout-runs.json` is `{ maxRuns: 3, runs: [{ run, at, commit, configSha256 }] }`.
A claim is `{ id, value, display, n, source: { file, field } | { url, title, accessed }, generated }`.

## Correctness Properties

### Property P01: Risk is an integer in [0, 100]
*For any* signal set and any schema-valid weights, `computeRisk(fuseAll(signals), weights)` is
an integer with `0 ≤ risk ≤ 100`.
**Validates: Requirements 5.4, 2.2**

### Property P02: Adding a scam signal never lowers risk
*For any* fused set `F`, scam signal `s` and schema-valid weights,
`computeRisk(fuse(F, fuseAll([s])), w) ≥ computeRisk(F, w)`.
**Validates: Requirements 5.1, 5.2, 5.3, 5.5**

### Property P03: Authority plus payment means stage 5 and risk ≥ 85
*For any* session in which accepted signals of `AUTHORITY_CLAIM` and `PAYMENT_DEMAND` arrive in
any order, in the same or different steps, among any other signals, every verdict from the step
where both are present onward has stage 5 and risk ≥ 85, for any schema-valid weights.
**Validates: Requirements 7.4, 2.3, 5.3**

### Property P04: Stage never goes down; stage 5 is absorbing
*For any* session of 1 to 30 arbitrary steps, the verdict stages form a non-decreasing sequence,
and every stage after a 5 is 5.
**Validates: Requirements 7.1, 7.2, 7.3**

### Property P05: Fusion is commutative
*For any* fused sets `a` and `b`, `fuse(a, b)` deep-equals `fuse(b, a)`.
**Validates: Requirements 6.1, 6.2, 6.3**

### Property P06: Fusion is idempotent
*For any* fused set `a`, `fuse(a, a)` deep-equals `a`; *for any* signal list `xs`,
`fuseAll([...xs, ...xs])` deep-equals `fuseAll(xs)`, and a step repeated with the same input
returns the same verdict.
**Validates: Requirements 6.3, 6.4**

### Property P07: Accepted evidence is grounded in the redacted window
*For any* window (code-mixed text, lexicon phrases, PII) and any candidates (grounded, mutated,
unknown ids, `source: "lexicon"`, confidence around 0.6), every signal in `step(...).accepted` has
evidence that is a substring of the redacted text of the window utterance named by its
`utteranceId`.
**Validates: Requirements 8.9, 8.2, 3.4, 4.1, 4.4**

### Property P08: Legitimate and neutral talk never reaches the keen
*For any* session whose windows are built from `LEGIT_MARKER` phrases and neutral words and whose
candidates are all `LEGIT_MARKER`, no step emits `keen`, and every verdict has stage < 5 and
risk < 70. Windows the Matcher reads as non-neutral are excluded by precondition (Requirement
8.8 defines the domain); the run fails if more than 10% are excluded.
**Validates: Requirements 8.8, 3.6, 5.2**

### Property P09: Verdicts do not depend on `lang`
*For any* state, window and candidates and any two languages, `step` returns deep-equal results.
**Validates: Requirements 8.7, 3.3**

### Property P22: Each threshold event fires at most once per session
*For any* session of 1 to 30 steps (including restored states and threshold jumps straight to
stage 5), each of `cut_in`, `taar` and `keen` is emitted at most once; it is emitted exactly once
if its threshold holds in the final verdict; and within one step the order is `cut_in`, `taar`,
`keen`.
**Validates: Requirements 8.4, 8.5, 8.6**

### Property P23: Fusion is associative
*For any* fused sets `a`, `b`, `c`, `fuse(fuse(a, b), c)` deep-equals `fuse(a, fuse(b, c))`.
**Validates: Requirements 6.3**

## Error Handling

- **Config.** `compileConfig` runs at module load on the bundled JSON. Any zod issue, a missing
  file, a type/file-name mismatch, a duplicate or over-long phrase, or a phrase changed by
  `redact` throws `EngineConfigError` with file and path only. CI loads the bundled config in a
  test, so a bad file cannot ship.
- **Inputs.** `step` assumes parsed input; boundaries call `StepInputSchema.safeParse` and handle
  failure themselves (the Worker answers 400; the station drops the window and logs nothing
  textual). Invalid candidates are dropped by `parseSignals`, never thrown.
- **Scripts.** Exit 0 on success, 1 on validation failure, 2 on a refusal (split already done,
  heldout run cap, dirty engine tree). Messages give file, line and rule, never turn text.

## Testing Strategy

Vitest 4 and fast-check 4 via `@fast-check/vitest`, ≥ 100 runs per property (P03, P04, P07 and
P22 use 300). Test names start with the property and requirement: `P05 · R6.3 fusion is
commutative`. Counterexamples are handled as pbt-honesty says.

Generators in `packages/engine/test/engine/arbitraries.ts`:

| Name | Produces |
|---|---|
| `signal` / `scamSignal` | any or scam type, confidence `fc.double({ min: 0, max: 1, noNaN: true })`, both sources, ids from `IdSchema` |
| `signalList` | 0 to 20 signals, duplicates and ties on purpose |
| `weights` | schema-valid weights at and above the floors, checked with `WeightsSchema` |
| `utteranceText` | code-mixed en/hi/ta/Hinglish/Tanglish words, fixture phrases, PII from the redaction arbitraries |
| `window` | 1 to 6 utterances with unique ids |
| `candidates` | grounded slices, mutated evidence, unknown ids, `source: "lexicon"`, confidence 0.55–0.65 |
| `session` | 1 to 30 `StepInput`s with increasing `now`, random `lang` |
| `legitWindow` | `LEGIT_MARKER` fixture phrases and a neutral vocabulary |

Matcher properties run against `test/engine/fixtures/lexicon.ts`, a small synthetic lexicon, and
again against the bundled lexicon once it has content. Example tests pin: each normalisation pair
of 3.2; LEGIT overlap suppression on "we will never ask for your OTP"; a 0.5-confidence candidate
confirmed by a lexicon hit and dropped without one; authority and payment three windows apart
giving `cut_in`, `taar`, `keen` in one step; a restored state that does not re-fire; explanation
order and cap. A purity test fails on `Date.now`, `Math.random`, `fetch`, `console.`, `node:`
imports or any `packages/corpus` import under `packages/engine/src`.

Scripts are tested with Vitest in `scripts/test/` on in-memory fixtures: schema and rule
violations, split determinism and partition, the refusal checks, metric definitions on
hand-built simulations (recall at `money_turn`, lead, null denominators, median of an even count)
and claim rounding.

## Proposed decisions (for docs/DECISIONS.md)

- **Session-cumulative fusion.** Rejected: risk from the current window only, which falls as
  lines scroll out and counts re-sent lines twice.
- **Token-sequence matching with offsets.** Rejected: a regex over a normalised copy, which
  cannot return verbatim evidence; and substring matching, which finds "pin" in "spinning".
- **LEGIT overlap suppression.** Rejected: none, which turns "we will never ask for your OTP"
  into a `CREDENTIAL_REQUEST` with a floor of 70 and a keen on a genuine bank call.
- **Thresholds and `llmMinConfidence` fixed in the schema.** Rejected: tunable thresholds, which
  let dev tuning quietly move the warning bar.
- **Total order for fusion ties.** Rejected: maximum confidence only, which is not commutative
  when two signals tie with different evidence.
- **Event ids from session id and type.** Rejected: random ids, which break purity.
- **Grounding split from confirmation.** `groundSignals` is shared with the Worker;
  confirmation needs the lexicon pass and runs only in `step`. Rejected: one function, which
  would make the Worker filter by confidence against ai-signal-layer 5.3.
- **Lexicon-only offline evaluation.** Rejected: evaluating through live models, which spends
  free quota and cannot be reproduced. The model path is measured by ai-signal-layer telemetry.
- **Corpus tools in `scripts/` with zod 4.6.7 and Vitest 4.1.12 added to the root
  devDependencies** (same pinned versions as the engine). Rejected: a corpus schema inside
  `@keen/engine`, which mixes tooling into the pure package.
