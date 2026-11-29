# Privacy audit, 29 Nov 2026

**How this was produced.** The builder agent read the code following
`.kiro/agents/prompts/privacy-auditor.md` (ops-hardening task 7.2). The `privacy-auditor` agent itself was
not run headless; the owner may still run it (`kiro-cli chat --no-interactive --agent-engine v3
--trust-workspace --agent privacy-auditor`) and compare. Commit audited: `88ec931` plus the working tree
of 29 Nov 2026. Read-only: no code was changed for this report.

**Result.** No Critical or High finding. Two Medium items need an owner check or decision, four Low items
are listed with the smallest fix.

## The five questions, boundary by boundary

| Boundary | 1 Redacted before it leaves? | 2 Audio | 3 Persisted past the session? | 4 Content in logs or telemetry? | 5 Secrets |
|---|---|---|---|---|---|
| Browser speech service (Web Speech) | Not Keen's pipe: the browser sends audio to its own vendor. Consent screen says so (live-station 5.1). | Keen never receives audio. | n/a | n/a | n/a |
| Station → Worker `POST /api/analyze` | Hold-back then `redactWindow` on the device (`apps/web/src/station/pipeline/holdback.ts:1-50`), then again in the Worker (`apps/worker/src/ai/analyze-input.ts:75-79`, whole window together). | None in the request. | No: the request is not stored. | `analyze_attempt` logs provider, model, outcome, latency only (`ai/analyze-service.ts:51`). | Token is `Authorization: Bearer`, never logged. |
| Worker → Groq / Workers AI | Redacted window only; `<transcript>` escaping in `packages/engine/src/ai/prompt.ts:5,14`. | None. | Providers' own retention is outside Keen. Consent screen names them. | Telemetry rows hold route, provider, model, latency, ok, degraded, retry, outcome (`migrations/0001_telemetry.sql`). | Groq key only in `env`, header to a fixed URL (`ai/groq.ts:28`). |
| Station → room WebSocket | Browser redacts first; the room redacts each utterance again (`room/messages.ts:30`). | None. | Transcript (last 50, ≤500 chars each) in Durable Object storage (`room/storage.ts`). `deleteAll()` at session end and on the 60-minute alarm, retried after 60 s if it fails (`room/effects.ts:28-36`). | `room_state_invalid` and `room_delete_failed` are fixed strings. | Token in `Sec-WebSocket-Protocol`, never in the URL (D15). |
| Worker → Telegram | Taar text is built from nickname, stage, plain label and the séance link only (`telegram/taar.ts`, `telegram/send-taar.ts`). No transcript or caller text can reach it: the input type has no such field. | None. | Telegram keeps the message. The link holds a guardian token valid until session end or 60 minutes. | Client logs method and HTTP status only (`telegram/client.ts:30`). | Bot token in the request path to `api.telegram.org`, from `env`. |
| D1 | `stations.nickname` is free text, limited to 1–24 characters with no number longer than five digits (`api.error.nickname`). `guardians.chat_id` exists only while paired (migration 0003). `tombstones` hold keys and numbers only (CHECK constraints, `packages/engine/src/graveyard/schema.ts`). | n/a | `rate_limits` rows expire (daily cron `cleanupRateLimits`). | No caller text in any table. | `rate_limits` keys use HMAC of the client address, never the address (`limits/client-key.ts`). |
| Logs | n/a | n/a | n/a | Every `console.*` call in `apps/worker/src` logs a fixed event name and at most route, provider, model, outcome, latency or an error *name*. The one that logged `error.message` (`app.ts:33`) was replaced by `log()` (commit `1d1ebd3`); property P59 failed against the old behaviour in a mutation check. | `pnpm secret-scan` clean. |
| Device storage | n/a | The family's recorded voice and the secret word stay in IndexedDB; P36 asserts they never leave (`apps/web/src/station/station-privacy.prop.test.ts`, `apps/web/src/private/store.ts`). | Settings, station credential, guardian key and séance token in browser storage, by design. | n/a | Only `VITE_TELEGRAM_BOT_USERNAME` and `VITE_SHOW_PENDING` exist; neither is secret. |

## Findings

| # | Severity | Finding | Where | Smallest fix |
|---|---|---|---|---|
| P1 | Medium (open until the owner checks) | Workers Logs "invocation logs" may record request headers. Tokens travel in `Authorization` and `Sec-WebSocket-Protocol` (D15). Not verified: this is owner task 3.3. | `apps/worker/wrangler.jsonc:7` (`observability.enabled: true`, `invocation_logs` not set) | Owner opens one `/api/analyze` and one `/ws/sessions/:id` entry. If any token value shows, set `observability.logs.invocation_logs: false` and run `pnpm --filter @keen/worker run types`. |
| P2 | Medium (decision) | A Telegram message keeps a séance link with a live guardian token. Anyone who can read the guardian's chat can join the call view until the session ends or 60 minutes pass. This follows safety rule 7 and D12, but PRIVACY.md should say it plainly. | `telegram/send-taar.ts:16-19` | Add one sentence to `docs/PRIVACY.md` (done in this change). No code change. |
| P3 | Low | The room redacts each utterance on its own, so a number split across two utterances is only caught by the browser hold-back (P24 allows this only when no number crosses a boundary). A modified client could send a split number to the paired guardians for the rest of that session. | `apps/worker/src/room/messages.ts:30` | Redact the new utterance with the last two transcript lines as context, as `redactWindow` does, and store only its own part. |
| P4 | Low | Analyze counters store the raw session ID in D1 for up to two days (`sess-min:<id>`, `calls:<id>`); the Graveyard hashes it (`graveyard/limits.ts`, `sessionSubject`). The ID alone grants nothing. | `apps/worker/src/limits/policy.ts:25,30` | Use `sessionSubject(key, sessionId)` for both keys. |
| P5 | Low | The séance URL path `/seance/<sessionId>` appears in request logs. The token is in the fragment and is not logged. | `session` routes, web router | None needed; noted so nobody moves the token into the path. |
| P6 | Low | Sixteen `console.*` calls in files outside the ops-hardening lane are not yet moved to `log()` (task 3.2). Each logs a fixed event name; none logs content. They are listed with a reason in `scripts/boundaries-allow.json`. | `ai/analyze-input.ts:20`, `ai/analyze-service.ts:34,43,51,59`, `graveyard/repo.ts:43`, `room/socket-registry.ts:45,54`, `room/storage.ts:39`, `routes/sessions.ts:30`, `routes/telegram.ts:38`, `session-room.ts:76,109`, `stations/service.ts:31`, `telegram/client.ts:18`, `telemetry/writer.ts:18` | Replace each with `log({ event, ... })` and delete its allowlist entry. |

## Checked and sound

- No audio path: a search for `getUserMedia` and `MediaRecorder` finds them only in `apps/web/src/private/` (`browser.ts`, `recorder.ts`, `mask.ts`); its chunks stay in memory and IndexedDB.
- Every D1 statement is parameterised; template strings only splice constant column lists (`stations/repo.ts`, `graveyard/repo.ts`).
- Tombstones cannot carry text: closed enums and integers, `.strict()`, and CHECK constraints in SQL.
- The model's output is parsed with zod; the rule engine, not the model, sets stage and risk (safety rules, model calls).
- `docs` and committed files hold no secret: `node scripts/secret-scan.mjs` is clean, `.dev.vars` is ignored, nothing under `private/` is tracked.
- A static page cannot reach other sites: `connect-src 'self'` and `default-src 'none'` in `apps/web/public/_headers`.

## Not covered

- What the browser vendor does with audio on the Web Speech path.
- Groq's and Cloudflare's own retention of the redacted text.
- The live site: at 09:29 UTC the deployed Worker still answered without the new headers, because the hardened build is not deployed yet.
