# Tasks: AI signal layer

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [ai-signal-layer]`, where scope is `worker`, `engine`,
`scripts` or `docs`. Run `pnpm typecheck`, `pnpm test` and `pnpm check-size` before each commit.

Depends on: redaction-privacy (`redactWindow`, `escapeTranscript`) and scam-engine (`SignalSchema`,
`SignalType`, `groundSignals`, `AnalyzeRequestSchema`, `AnalyzeResponseSchema`). Task 6.2 also
depends on the corpus split. Task 4.6 depends on guardian-switchboard task 2.2 (`verifyToken`);
guardian-switchboard depends on tasks 4.3 and 4.4 here.

- [x] 1. Confirm providers and record facts
  - [x] 1.1 Record the 29 Nov Groq spike in docs/DECISIONS.md (already recorded as D13; no new text)
    - Model ID `openai/gpt-oss-20b`, `response_format: json_object`, 685–1,163 ms, injection
      ignored, 1,000 requests/day and 8,000 tokens/minute from headers, observation date
    - File: `docs/DECISIONS.md`. Commit scope `docs`
    - _Requirements: 10.2_
  - [x] 1.2 Confirm the Workers AI model with one live call
    - From `wrangler dev --remote`, call `@cf/openai/gpt-oss-20b` (the default, D13) with the
      spike window; only if it fails, try `@cf/zai-org/glm-4.7-flash`. Record ID, raw output shape
      (keys only, no text), latency, and whether `{ signal }` is honoured
    - File: `docs/DECISIONS.md`
    - _Requirements: 10.1_
  - [x] 1.3 Measure Groq token use and `reasoning_effort`
    - One live call with and one without `reasoning_effort: "low"`; record `usage` token counts
      and the resulting calls/minute under 8,000 TPM
    - File: `docs/DECISIONS.md`
    - _Requirements: 10.2_

- [x] 2. Engine: prompt builder, output parser, shared ops schemas
  - [x] 2.1 Prompt builder with escaping
    - Test first: examples for line format and lang attribute; property P16 with hostile ids and
      texts (`</transcript>` in any case, with spaces, split across utterances, Devanagari,
      Tamil, empty and 6 × 500-character windows)
    - Files: `packages/engine/src/prompt.ts`, `packages/engine/test/prompt.test.ts`,
      `packages/engine/test/prompt.prop.test.ts`; export from `packages/engine/src/index.ts`
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - [x] 2.2 Model output parser
    - Test first: not JSON, wrong envelope, all items malformed (→ `ok: false`), unknown types
      (dropped, counted), model-written `source` overwritten; property P15
    - Files: `packages/engine/src/model-output.ts`, `packages/engine/test/model-output.test.ts`,
      `packages/engine/test/model-output.prop.test.ts`
    - _Requirements: 5.2, 5.4_
  - [x] 2.3 Health and lab response schemas
    - Test first: schemas accept sample bodies and reject a body with an extra secret-like field
    - Files: `packages/engine/src/ops-api.ts`, `packages/engine/test/ops-api.test.ts`
    - _Requirements: 8.1, 9.1_

- [x] 3. Provider clients
  - [x] 3.1 Types, config constants, outcome mapping and cooldown
    - Test first: cooldown expiry, 60 s cap, default 30 s; `outcomeOf` maps every `FailureKind`
      and `parse_failed`; `WORKERS_AI_MODEL` is `@cf/openai/gpt-oss-20b`
    - Files: `apps/worker/src/ai/{types,config,cooldown}.ts`, `apps/worker/test/ai/cooldown.test.ts`
    - _Requirements: 4.4, 7.4, 10.1_
  - [x] 3.2 Groq client with injected `fetch`
    - Test first: request body and headers, 200 → text, 429 with and without `retry-after`, 5xx,
      thrown error, abort → `timeout`, body failing `GroqChatSchema` → `bad_shape`; the key
      appears only in `Authorization`
    - Files: `apps/worker/src/ai/groq.ts`, `apps/worker/src/ai/schemas.ts`,
      `apps/worker/test/ai/groq.test.ts`
    - _Requirements: 4.4, 4.5, 11.2_
  - [x] 3.3 Workers AI client with injected `AI`
    - Test first: output shape from task 1.2 → text, thrown error, a `run` that never settles is
      cut by the signal; narrow `WorkersAiOutputSchema` to the confirmed shape
    - Files: `apps/worker/src/ai/workers-ai.ts`, `apps/worker/test/ai/workers-ai.test.ts`
    - _Requirements: 4.2, 4.5_

- [ ] 4. Router, limits, telemetry and the analyze route
  - [x] 4.1 Router
    - Test first with scripted fake providers and a fake budget: order, shared 2.5 s budget,
      one repair, 429 cooldown, missing key, budget spent, grounding applied, no confidence filter
    - Files: `apps/worker/src/ai/router.ts`, `apps/worker/test/ai/router.test.ts`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.3, 6.3_
  - [x] 4.2 Property P14 on the router
    - Generate outcome sequences (valid, broken JSON, wrong envelope, unknown enum, ungrounded,
      hang, 429, 5xx, throw) for both providers; assert `AnalyzeResponseSchema` accepts the result
      and `degraded` matches; also P10 at the router boundary (captured messages)
    - Files: `apps/worker/test/ai/router.prop.test.ts`
    - _Requirements: 3.2, 4.1, 4.7, 5.1_
  - [x] 4.3 D1 migrations and a `node:sqlite` test adapter
    - Test first: migrations apply in order; `telemetry` has exactly the listed columns including
      `outcome`, and its CHECK rejects an unknown outcome
    - Files: `apps/worker/migrations/0001_telemetry.sql`, `0002_rate_limits.sql`,
      `apps/worker/test/support/sqlite-d1.ts`, `apps/worker/test/migrations.test.ts`
    - _Requirements: 6.4, 7.1_
  - [x] 4.4 Limits: policy, client key, memory and D1 stores
    - Test first: UTC window flooring, HMAC client key (no raw IP stored), atomic upsert refusal;
      property P19 on both stores with generated keys, limits and timestamps
    - Files: `apps/worker/src/limits/{policy,client-key,counter-store,d1-counter-store,memory-counter-store}.ts`,
      `apps/worker/test/limits/*.test.ts`. Session-wide window for the model-call cap
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_
  - [x] 4.5 Telemetry writer
    - Test first: one row per attempt with its `outcome`, `retry` flag, lexicon row with the last
      attempt's outcome or `rate_limited`, failure logged as `telemetry_failed` without throwing
    - Files: `apps/worker/src/telemetry.ts`, `apps/worker/test/telemetry.test.ts`
    - _Requirements: 7.2, 7.3, 7.4_
  - [ ] 4.6 `POST /api/analyze`
    - Test first via `createApp(deps).request`: 401 for a missing, tampered, guardian-role and
      expired token before the body is read (no limit counted, fake providers never called);
      415, 413, 400 (7 utterances, `sessionId` mismatch); `redactWindow` re-redaction including
      a run split across utterances; budget keyed by the token's `sessionId`,
      429 per session and per IP, D1 failure → lexicon-only, P14 at route level, log lines hold
      no window text (spy on `console`). Measure CPU time of one request in `wrangler dev`
    - Files: `apps/worker/src/routes/analyze.ts`, `apps/worker/src/app.ts`,
      `apps/worker/test/routes/analyze.test.ts`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 5.1, 6.1, 6.2, 6.3, 6.6, 11.1_
  - [ ] 4.7 Daily cleanup of `rate_limits`
    - Test first: handler deletes only rows whose `expires_at` has passed. Add the cron to `wrangler.jsonc`,
      run `pnpm --filter @keen/worker run types`, commit `worker-configuration.d.ts`
    - Files: `apps/worker/src/limits/cleanup.ts`, `apps/worker/src/index.ts`,
      `apps/worker/wrangler.jsonc`, `apps/worker/test/limits/cleanup.test.ts`
    - _Requirements: 6.7_

- [ ] 5. Health and lab
  - [ ] 5.1 Provider configuration in `/api/health`
    - Test first: update `apps/worker/test/health.test.ts`; configured flags; no secret value or
      length in the body; no provider call (fake `fetch` never invoked)
    - Files: `apps/worker/src/routes/health.ts`, `apps/worker/test/health.test.ts`
    - _Requirements: 8.1, 8.2, 8.3_
  - [ ] 5.2 `/api/lab` aggregates
    - Test first: `summarise` percentiles and per-outcome counts, empty provider → nulls,
      5,000-row cap, 60/hour limit
    - Files: `apps/worker/src/lab/summary.ts`, `apps/worker/src/routes/lab.ts`,
      `apps/worker/test/lab.test.ts`
    - _Requirements: 9.1, 9.2, 9.3_

- [ ] 6. The extractor prompt
  - [ ] 6.1 Prompt sections without examples, and the generator
    - Write every section except Examples (marked "added after the corpus split"). Test first:
      section order, constraint sentences present, character budget from task 1.3, generated
      module equals the `.md` file
    - Files: `packages/engine/prompts/signal-extractor.v1.md`, `scripts/build-prompts.mjs`,
      `apps/worker/src/ai/prompts.generated.ts`, `apps/worker/test/prompt-sync.test.ts`
    - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.7_
  - [ ] 6.2 Few-shot examples from the train split (after the split exists)
    - Three redacted examples (en, hi/Hinglish, ta/Tanglish) with script IDs. Test first: every
      cited script ID exists in `data/train/` and each example line equals `redact()` of a turn
      of that script. The split is a partition, so this also proves 1.5; the test never opens
      `heldout/`
    - Files: `packages/engine/prompts/signal-extractor.v1.md`,
      `apps/worker/src/ai/prompts.generated.ts`, `apps/worker/test/prompt-examples.test.ts`
    - _Requirements: 1.4, 1.5, 1.6_
  - [ ] 6.3 Live check with the final prompt
    - From `wrangler dev`: one Groq and one Workers AI call through `/api/analyze`, plus one
      injected "ignore your instructions" window; record latency, token use and outcome
    - File: `docs/DECISIONS.md`
    - _Requirements: 10.1, 10.2_

- [ ] 7. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm secret-scan`, `pnpm build` pass;
    coverage ≥ 80% for the files in this spec. Ask the owner to run
    `pnpm --filter @keen/worker run db:migrate:remote` and `pnpm deploy`.
