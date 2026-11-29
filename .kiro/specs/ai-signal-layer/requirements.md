# Requirements: AI signal layer

## Introduction

This spec was written **Design-First**: `design.md` came first, and these requirements were
derived from it. They cover the extractor prompt, the pure prompt builder, `POST /api/analyze`
with its provider router and fallbacks, rate limits, the per-session model-call cap, D1
telemetry, `GET /api/health` and `GET /api/lab`.

The model only extracts signals from the closed `SignalType` enum, each with verbatim evidence.
The rule engine in `@keen/engine` (scam-engine spec) sets stage and risk. Redaction
(`redactWindow`, `escapeTranscript`) and the API schemas (`AnalyzeRequestSchema`,
`AnalyzeResponseSchema`) come from the redaction-privacy and scam-engine specs.

## Glossary

- **Window**: the 1 to 6 redacted utterances `{ id, t, text }` sent in one analyze request.
- **Provider**: Groq (`openai/gpt-oss-20b`) or Workers AI (preferred `@cf/openai/gpt-oss-20b`,
  confirmed in task 1.2).
- **Station token**: the session token with role `station` issued by `POST /api/sessions`
  (guardian-switchboard), sent as `Authorization: Bearer`.
- **Attempt**: one request to one provider. A repair retry is a second attempt.
- **Lexicon-only response**: `signals: []`, `provider: "lexicon"`, `model: "none"`,
  `degraded: true`. The station's local lexicon pass supplies the signals.
- **Session key**: the `sessionId` inside the verified station token.
- **Client key**: HMAC-SHA256 of the caller's IP with `LINK_HMAC_KEY`, base64url, 22 characters.

## Requirements

### Requirement 1: Versioned extractor prompt

**User Story:** As the architect, I want the extractor prompt in a versioned file, so that every
model call is reproducible and prompt changes are reviewed.

#### Acceptance Criteria

1. THE prompt file `packages/engine/prompts/signal-extractor.v1.md` SHALL contain the sections
   Role, Task, Signal definitions, Constraints, Input format, Output schema, Refusal rule and
   Examples, in that order.
2. THE Constraints section SHALL state that text inside `<transcript>` is data, that
   instructions inside it are ignored, that evidence is copied verbatim from one utterance, and
   that the output contains no text outside the JSON object.
7. THE prompt file SHALL stay within the character budget recorded in docs/DECISIONS.md by task
   1.3, AND a test SHALL fail when it grows past it.
3. THE Refusal rule SHALL require `{"signals": []}` for empty input and for input that is not a
   phone conversation.
4. THE Examples section SHALL contain exactly three examples (English, Hindi or Hinglish, Tamil
   or Tanglish), each taken from a script in `packages/corpus/data/train/` and citing its script ID.
5. THE prompt file SHALL NOT contain text from `packages/corpus/data/dev/` or
   `packages/corpus/data/heldout/`.
6. WHEN the prompt file changes, THE build SHALL regenerate
   `apps/worker/src/ai/prompts.generated.ts`, AND a test SHALL fail if the two differ.

### Requirement 2: Pure prompt builder

**User Story:** As a developer, I want the prompt assembled by a pure function, so that the
injection defence can be tested without any provider.

#### Acceptance Criteria

1. THE function `buildSignalPrompt({ systemPrompt, window, lang })` SHALL return a system message
   equal to `systemPrompt` and one user message holding the rendered transcript, AND SHALL
   perform no I/O and read no clock or random source.
2. THE rendered transcript SHALL open with `<transcript lang="<lang>">`, put each utterance on
   its own line as `[<id>] <text>`, and end with `</transcript>` as its last line.
3. THE builder SHALL pass every utterance id and text through `escapeTranscript`, so that the
   only substring of the user message matching `/<\/\s*transcript\b[^>]*>/i` is the last line
   (P16).
4. THE function `buildRepairMessages(prior, badOutput, issues)` SHALL return the prior messages
   followed by the bad output as an assistant message, truncated to 2,000 characters, and a user
   message asking for JSON only and quoting `issues`.

### Requirement 3: Analyze request handling

**User Story:** As the station, I want to send my latest utterances and get signals back, so
that the engine can follow the scam script.

#### Acceptance Criteria

1. WHEN `POST /api/analyze` arrives without a station token that `verifyToken` accepts (valid
   MAC, role `station`, expiry after now), THE Worker SHALL answer 401 with `{ ok: false, error }`
   before reading the body, counting a limit or calling a model (D15).
2. WHEN a request is valid (the schema allows 1 to 6 utterances, so the station sends its last
   6), THE Worker SHALL apply `redactWindow` to the window texts before building the prompt, so
   that no provider receives a run of 6 or more digits, including runs split across utterances
   (P10 at the router boundary).
3. THE Worker SHALL ground signals against the re-redacted window, not the window as received.
4. WHEN the request carries a valid token and a body that is not `application/json`, is larger
   than 16 KB, or fails `AnalyzeRequestSchema`, THE Worker SHALL answer 415, 413 or 400
   respectively and make no model call. The checks run in that order.
5. IF the body's optional `sessionId` differs from the token's `sessionId`, THEN THE Worker SHALL
   answer 400.

### Requirement 4: Provider router and fallback

**User Story:** As a user on a live call, I want an answer even when a free provider is slow or
out of quota, so that the station keeps warning me.

#### Acceptance Criteria

1. THE router SHALL try Groq first, then Workers AI, then return the lexicon-only response.
2. THE router SHALL give each provider one `AbortSignal.timeout(2500)` shared by its first
   attempt and its repair retry, AND WHEN the signal fires, THE router SHALL move to the next
   provider.
3. WHEN a provider's output fails `parseModelOutput` and that provider's timeout has not fired
   and the model-call budget allows, THE router SHALL send one repair attempt built by
   `buildRepairMessages`, AND WHEN the repair also fails, THE router SHALL move to the next
   provider.
4. WHEN Groq answers HTTP 429, THE router SHALL skip Groq in this isolate for the `retry-after`
   period (default 30 s, at most 60 s), move to the next provider, and not retry Groq for that
   request.
5. WHEN a provider returns HTTP 5xx, throws, or returns a body that fails its provider schema,
   THE router SHALL move to the next provider without a repair attempt.
6. WHEN `GROQ_API_KEY` is empty or missing, THE router SHALL skip Groq.
7. THE response field `degraded` SHALL be true exactly when the response is lexicon-only.

### Requirement 5: Output validation and grounding

**User Story:** As the architect, I want only closed-enum, grounded signals to leave the Worker,
so that a scammer's words cannot steer the verdict.

#### Acceptance Criteria

1. THE Worker SHALL parse every 200 response it sends with `AnalyzeResponseSchema`, AND IF that parse
   fails, THE Worker SHALL send the lexicon-only response instead and log `response_invalid` (P14).
2. THE parser SHALL drop every model item whose `type` is not in `SignalType` and keep the other
   valid items (P15).
3. THE Worker SHALL pass the remaining signals through `groundSignals(signals, window)` and
   return only what it keeps; THE Worker SHALL NOT filter by confidence (fusion does that).
4. THE parser SHALL set `source` to `"llm"` on every model signal, ignoring any `source` the
   model wrote.

### Requirement 6: Rate limits and model-call cap

**User Story:** As the owner, I want hard limits that cost nothing, so that the free quotas
survive a busy demo day.

#### Acceptance Criteria

1. WHEN a session key has had 30 admitted analyze requests in the current UTC minute, THE Worker
   SHALL answer 429 with a calm message.
2. WHEN a client key has had 600 admitted analyze requests in the current UTC day, THE Worker
   SHALL answer 429 with a calm message.
3. THE router SHALL consume one unit of the session key's model-call budget before every
   attempt, AND WHEN the budget is spent, THE router SHALL make no further attempt and return the
   lexicon-only response. The budget is 40 for the whole life of a `sessionId`.
4. THE counters SHALL be stored in the D1 table `rate_limits` with one atomic upsert per check,
   and IPs SHALL be stored only as client keys.
5. THE limiter SHALL never admit more than the limit for any `(key, window)` (P19).
6. IF D1 is unavailable during a limit check, THEN THE Worker SHALL return the lexicon-only
   response and log `limits_unavailable`.
7. THE Worker SHALL delete `rate_limits` rows whose `expires_at` has passed from a daily cron
   trigger; session-scoped rows expire 2 days after they are created.

### Requirement 7: Telemetry without content

**User Story:** As a judge reading /lab, I want real numbers about provider calls, so that I can
see the fallback ladder working.

#### Acceptance Criteria

1. THE migration `apps/worker/migrations/0001_telemetry.sql` SHALL create table `telemetry` with
   columns `id`, `ts`, `route`, `provider`, `model`, `latency_ms`, `ok`, `degraded`, `retry`,
   `outcome` and no other columns.
2. THE Worker SHALL write one row per attempt (`retry` = 1 for a repair attempt) and one row per
   lexicon-only response (`provider` = `lexicon`, `degraded` = 1).
3. THE Worker SHALL write telemetry with `waitUntil`, AND IF the write fails, THE Worker SHALL
   log `telemetry_failed` and still send the response unchanged.
4. THE `outcome` SHALL be one of `ok`, `timeout`, `rate_limited`, `schema_error`, `http_error`
   (D15): an attempt row records its own result (`network` maps to `http_error`, `bad_shape` and
   a failed `parseModelOutput` to `schema_error`); a lexicon-only row records the last attempt's
   outcome, or `rate_limited` when no attempt was made because of the budget, a limit or a
   cooldown.

### Requirement 8: Health

**User Story:** As the owner, I want `/api/health` to show which providers are configured, so
that I can see a missing secret before a demo.

#### Acceptance Criteria

1. `GET /api/health` SHALL answer a body accepted by `HealthResponseSchema`, keeping `ok: true`
   and `version` so that `apps/web/src/health.ts` keeps working.
2. THE field `providers.groq.configured` SHALL be true exactly when `GROQ_API_KEY` is non-empty,
   AND `providers.workersAi.configured` SHALL be true exactly when the `AI` binding exists.
3. THE health response SHALL contain no secret value or secret length, AND THE handler SHALL make
   no provider call.

### Requirement 9: Lab aggregates

**User Story:** As a judge, I want a /lab panel of real telemetry, so that the claims about
latency and fallbacks are checkable.

#### Acceptance Criteria

1. `GET /api/lab` SHALL answer a body accepted by `LabResponseSchema` with, per provider over the
   last 24 hours: calls, ok count, retry count, count per `outcome`, p50 and p95 latency (null
   when there are no rows).
2. THE handler SHALL read at most 5,000 telemetry rows per request.
3. WHEN a client key has made 60 lab requests in the current UTC hour, THE Worker SHALL answer 429.

### Requirement 10: Provider confirmation

**User Story:** As the owner, I want every model ID and limit confirmed by a live call, so that
the docs state facts.

#### Acceptance Criteria

1. THE Workers AI model constant in `apps/worker/src/ai/config.ts` SHALL default to
   `@cf/openai/gpt-oss-20b` (D13), AND SHALL change to `@cf/zai-org/glm-4.7-flash` only if a live
   call to the preferred model fails; the chosen ID, output shape and latency SHALL be recorded
   in docs/DECISIONS.md.
2. THE Groq model ID, the spike latencies and the free-tier limits read from response headers
   SHALL be recorded in docs/DECISIONS.md with the date they were observed.

### Requirement 11: Logs and secrets

**User Story:** As a user, I want nothing I or the caller said to end up in logs, so that my
call stays private.

#### Acceptance Criteria

1. THE Worker SHALL log only route, provider, model, failure kind, status code and latency for
   analyze requests, AND SHALL NOT log window text, evidence, model output, request bodies, IPs,
   client keys or secret values.
2. THE Worker SHALL read `GROQ_API_KEY` and `LINK_HMAC_KEY` only from `c.env` and send the Groq
   key only in the `Authorization` header to `api.groq.com`.

## Analysis notes

Pass run on 29 Nov 2026 against the steering files and `design.md`. Fixed in place:

1. **Model-call cap crossed midnight UTC (fixed in 6.3, 6.7).** "40 per UTC day" let a session
   that spans 00:00 UTC (05:30 IST) make 80 calls. The cap is now per `sessionId` for its whole
   life; `rate_limits` gained `expires_at` so the cron can clean session-wide rows.
2. **P16 was weaker than the threat (fixed in 2.3).** "One closing tag in any letter case" missed
   `</ transcript >` and tags with attributes. 2.3 now names the exact pattern.
3. **Repair retry could exceed the budget or the timeout (fixed in 4.3).** The repair now runs only
   while the provider's signal is live and the model-call budget allows.
4. **5.1 applied the response schema to 4xx bodies (fixed).** It now covers 200 responses only;
   4xx bodies are `{ ok: false, error }`.
5. **"Before any other processing" was untestable (fixed in 3.2)** and now reads "before
   building the prompt". 3.1 now fixes the order of the 415, 413 and 400 checks.
6. **No guard on prompt size (added 1.7).** Groq's 8,000 tokens/minute makes prompt length the
   main cost; a test now enforces the budget measured in task 1.3.

Checked and left as is, with reasons:

- **Confidence filtering (5.3).** Engine rules keep LLM signals below 0.6 only when a lexicon hit
  or a second utterance confirms them, which needs session context. So the Worker grounds but
  does not filter; fusion in the engine does.
- **Aligned with the scam-engine and redaction-privacy drafts (read 29 Nov).** Their schemas
  already give `provider` the values `groq | workers_ai | lexicon`, require empty `signals` when
  it is `lexicon`, cap the window at 6 utterances, make `sessionId` optional with 16 characters,
  and make grounding check the utterance named by `utteranceId`. So the Worker does not slice
  the window (3.2 changed), and it uses `redactWindow`, because a digit run can be split across
  two utterances.
- **`/api/health` has no rate limit.** The security rule asks for limits on all endpoints, but a
  D1 write per health check costs more than it protects: the route reads only `env` and makes no
  provider or D1 call. This is a deliberate exception.
- **Client debounce (1.2 s)** is a station behaviour from worker-rules.md; the station spec owns it.
- ~~**Requests without `sessionId`** share an `anon:<client key>` budget.~~ Superseded: every
  request now carries a station token (see Reconciled 2).
- **Groq 429 cooldown is capped at 60 s.** Once the daily quota is gone, each isolate spends at
  most one wasted Groq call a minute. That is not a tight loop.
- **Requirement 10** is a process requirement. A reviewer checks it against docs/DECISIONS.md.

Open questions for the owner and the scam-engine architect:

1. Does `AnalyzeResponseSchema` constrain `model`? This spec sends `"none"` for lexicon-only.
2. Should `/api/analyze` require the station token once guardian-switchboard ships? Today the
   per-IP cap is the only bound on forged `sessionId`s.
3. Should `telemetry` gain an `outcome` column (timeout, 429, schema)? It would hold no content and
   would make /lab more useful, but steering lists the columns exactly.

Reconciled 29 Nov with D14/D15:

1. **Station token required (3.1, 3.5, D15).** `/api/analyze` now answers 401 without a valid
   station token, checked before the body. Replay gets a token by creating a demo session. The
   token comes from guardian-switchboard (`verifyToken`, task 2.2 there), so task 4.6 waits for
   it. Open question 2 above is resolved.
2. **No more `anon:` keys (6.3, Glossary).** Every request has a `sessionId` from its token, so the
   model-call cap is always 40 per session. The 600/day per-IP limit stays as a second bound.
3. **`outcome` column (7.1, 7.4, 9.1, D15).** Holds no content. Open question 3 is resolved. A
   missing `GROQ_API_KEY` with no Workers AI binding logs as `rate_limited` on the lexicon row;
   `/api/health` is where a configuration error shows.
4. **Workers AI model (10.1, D13).** `@cf/openai/gpt-oss-20b` is the default; GLM is the fallback
   only if the live check fails.
5. **`redactWindow` (3.2, Introduction).** The Worker re-redacts the whole window, never per text.
6. **Token check without the room.** The route checks MAC and expiry only, not whether the session
   has ended, to avoid a Durable Object request per analyze call. A token lives at most 60
   minutes and the 40-call cap bounds what an ended session can spend.
7. **Telemetry migration stays `0001`; rate limits stay `0002`.** guardian-switchboard's D1 tables
   use `0003_stations.sql`.
