# Privacy audit (independent run), 29 Nov 2026

**Who and how.** The `privacy-auditor` agent, run independently of the builder-lane audit
(`privacy-audit-2026-11-29.md`) and the integration review (`integration-review-2026-11-29.md`). I read
`.kiro/steering/safety-privacy.md`, `docs/PRIVACY.md` and the code on every path below. No code was
changed. The only file written is this report.

**Commit.** Started at `d3887ef`. Two commits landed on `main` during the audit (`c2909fb`, `8c690b0`,
risk-only taar stage label). I read their diff (`git diff d3887ef HEAD`): they change stage numbers and
label keys only and add no content path. Line numbers below are for `8c690b0`.

**Commands run (all read-only).**
- `node scripts/validate-candidates.mjs` (ok), `validate-corpus.mjs` (ok), `validate-demo.mjs` (ok),
  `secret-scan.mjs` (clean), `check-boundaries.mjs` (ok, 35 allowed with a reason).
- `pnpm --filter @keen/engine exec vitest run test/redaction`: 17 files, 172 tests passed.
- `pnpm --filter @keen/worker exec vitest run test/log.prop.test.ts test/log.test.ts test/switchboard/do/wipe.test.ts test/switchboard/room/wipe-pending.prop.test.ts test/switchboard/room/wipe-pending.test.ts test/switchboard/room/taar-privacy.prop.test.ts test/switchboard/routes/telegram.prop.test.ts`:
  6 files, 47 tests passed (`do/wipe.test.ts` is not picked up by the plain Vitest config, so it did not run here).
- `pnpm --filter @keen/web exec vitest run src/station/station-privacy.prop.test.ts src/private/mask.prop.test.ts src/private/mask.test.ts src/station/core/persist.test.ts`:
  4 files, 22 tests passed.
- A one-off `node` import of `apps/web/src/private/mask.ts` to test the secret-word mask on six
  inputs (output quoted in H1).
- `git grep` scans of the committed corpus, candidates, ghosts, demo script, lexicons and fixtures
  for digit runs of 6 or more, emails, UPI IDs, PAN, IFSC, `+91` and 10-digit mobile numbers, common
  Indian names, agencies and brands.

**Result.** No Critical. 1 High, 4 Medium, 10 Low. Five claims in `docs/PRIVACY.md` are wrong and
one is overstated. The fixes for the earlier M3 (wipe marker) and M4 (room re-redaction window)
are in place and their tests pass.

## The five questions, boundary by boundary

| Boundary | 1 Redacted before it leaves? | 2 Audio | 3 Kept past the session? | 4 Content in logs or telemetry? | 5 Secrets |
|---|---|---|---|---|---|
| Web Speech (browser vendor) | Not Keen's pipe. The station uses finals only. Interim text stays in the recogniser module (`station/speech/recognizer.ts:118-129`). | Browser to its vendor only. Keen opens no call-audio stream. `getUserMedia` appears only in `private/browser.ts:12` for the setup recording. | n/a | n/a | n/a |
| Station → `POST /api/analyze` | Mask (`station/runtime.ts:250`), then hold-back with `redactWindow` (`pipeline/holdback.ts:28-31,50-66`). Only released text is sent (`runtime.ts:233,238`), at most 6 utterances (`pipeline/window.ts:3`). The Worker redacts the whole window again (`ai/analyze-input.ts:75-78`). | None | No. The request is not stored. Rate-limit rows keep the raw session ID for up to 2 days (L4). | `analyze_attempt` logs provider, model, outcome and latency (`ai/analyze-service.ts:51`). Telemetry columns have no content (`migrations/0001_telemetry.sql`, `telemetry/rows.ts:20-31`). | Station token in `Authorization`. Never logged. |
| Worker → Groq / Workers AI | Redacted window inside `<transcript>`, escaped (`packages/engine/src/ai/prompt.ts:14,18`). Body is `messages` only, with no user or session field (`ai/groq.ts:30-33`, `ai/workers-ai.ts:27`). | None | Each provider's own retention applies (not covered). | No | `GROQ_API_KEY` goes only in the provider header (`groq.ts:30`). |
| Room WebSocket | Hold-back output only (`runtime.ts:223`). The room redacts each new line with the last 5 stored lines and fixes the earlier half (`room/messages.ts:29-38`). Verdicts carry keys and signal types, never evidence (`room-messages.ts:16-18,69-73`). | None | DO storage holds `room` and `transcript` (≤50 × ≤500 chars) (`room/storage.ts:35`). Both are deleted at `end_session`, on replacement and at the 60-minute alarm (`room/lifecycle.ts:87-93`, `room/core.ts:42-45`). The wipe-pending marker blocks revival (`session-room.ts:50,92-93`, `room/effects.ts:32-46`). One gap: L3. | `socket_failed`, `room_state_invalid`, `room_delete_failed` and `room_mark_failed` carry no payload. | Token in `Sec-WebSocket-Protocol` (`routes/ws.ts:21-28`). Never in the URL. |
| Telegram send | Taar = nickname, stage, plain label, séance link and a callback of session ID + gid (`telegram/taar.ts:13-26`, `telegram/send-taar.ts:9-19`). The nickname cannot hold a number or link (`switchboard/nickname.ts:6,14`). | None | Telegram keeps the message and its live guardian link (documented). | `telegram request failed {method,status}` (`telegram/client.ts:32,35`). | Bot token is in the request path only and is never logged. |
| Telegram webhook | Secret compared in constant time, fail-closed (`routes/telegram.ts:61-65`). Updates parsed with zod. Only `/start`, `/stop` and the hang-up callback act. Free text is not stored. | None | `/stop` deletes the chat's rows (`telegram.ts:33-43`). | `room call failed` (fixed string, `telegram.ts:38`). | `TELEGRAM_WEBHOOK_SECRET` from env. |
| D1 (0001–0004) | No text columns except `stations.nickname` (validated). Tombstones are enums, ints and keys under CHECK constraints (`0004_tombstones.sql`). | n/a | Cron deletes `rate_limits`, expired `pairing_codes` and pending tombstones older than 30 days (`index.ts:13-17`). `telemetry` is kept. | No content in any table. | Client keys are an HMAC of the IP (`limits/client-key.ts:10-15`). |
| Graveyard | Tombstone schema is `.strict()` with enums only (`engine/graveyard/schema.ts:11-25`). The station sends keys (`graveyard/client.ts:34-41`). Rows stay pending until an admin approves. | n/a | Pending rows are deleted after 30 days (`graveyard/cleanup.ts:8-10`). | `tombstone_bad_row {id}` holds a random server ID (`graveyard/repo.ts:43`). | Admin token compared in constant time. |
| Worker logs | `log()` takes a closed schema (`log.ts:16-35`). `onError` logs route and error name only (`policy/unhandled.ts:10-15`). 14 `console.*` calls still bypass `log()`. Each was read and is content-free (L6). | n/a | Workers Logs retention (Cloudflare). | None found in code. Platform invocation logs not verified (M3). | None found. |
| Device storage | n/a | The family recording is in IndexedDB (`private/store.ts:1-2`). Played locally (`station/effects.ts:71-82`), never uploaded. | localStorage: `keen.station`, `keen.settings`, `keen.setup.done`, `keen.viewer`, `keen.guardian.*`. sessionStorage: `keen.station.session` (`station/core/persist.ts:7-15`), `keen.seance.<id>` (token), `keen.seance.state.<id>` (numbers only, `seance/core/persist.ts:5-10`). | n/a | Only `VITE_TELEGRAM_BOT_USERNAME` and `VITE_SHOW_PENDING` exist (`apps/web/.env.example`). No secret name in `apps/web/dist`. |
| Service worker | Precaches static assets. Runtime-caches script fonts only. `/api` and `/ws` are never served from the SW (`apps/web/vite/pwa.ts:14-25`). | No | No user data in caches. | n/a | n/a |
| Replay | Real pipeline. `privateStore: null` and `keepSnapshot: false` (`replay/useReplay.ts:75`, `station/useStationRuntime.ts:161,185`). Demo room has one `demo` guardian with `chatId: null` (`routes/sessions.ts:47-48`), so no taar is sent (`room/alerts.ts:28`). | Scripted, synthetic | Demo room is deleted at its 60-minute alarm. | Telemetry only | Demo token in the URL fragment. |
| Rehearsal | No session, model or microphone. Only `GET /api/graveyard` (`rehearsal/RehearsalPage.tsx:22-32`). | No | No | No | No |
| keen-mcp | `analyze_transcript` redacts the whole input before the engine (`packages/mcp/src/replay.ts:32-35`). `redact_text` returns redacted text and counts. Corpus tools never read `heldout` or `all` (`repo-reader.ts:3-6`). | No | Writes nothing. | stderr logs the error name only (`mcp/src/index.ts:13`, `tools/propose-phrase.ts:60`). | None |
| Red-team agent and candidates | Candidates pass `validate-candidates` (redaction leaves every turn unchanged). The only 6+ digit runs are the metadata date `2026-11-29`. | No | Committed by design, pending owner review. | n/a | Agent reads are not denied for `.dev.vars` or `private/` (L9). |
| Committed corpus | 247 lines across `data/*`, `demo/` and `candidates/`. No 6+ digit run, email, UPI, PAN, IFSC, `+91`, mobile number, or common Indian name, agency or brand found. `validate-corpus` ok. | No | n/a | n/a | n/a |

## Findings

### CRITICAL
None.

### HIGH

**H1. The secret-word mask fails whenever the recogniser writes the word differently from how it was
stored, so the word reaches Groq or Workers AI, Durable Object storage and every séance.**
- Where: `apps/web/src/private/mask.ts:13-31` (exact, whole-word, case-insensitive NFC match; no
  transliteration, no fuzzy match, nothing joins adjacent finals); `apps/web/src/station/runtime.ts:250`
  (mask runs per final); `apps/web/src/setup/secret-input.ts:8-12` (one spelling is stored);
  `apps/web/src/station/useStationRuntime.ts:102` (a failed `getSecret()` sets the word to `null`, so
  the mask fails open). The P36 property (`apps/web/src/station/station-privacy.prop.test.ts:19-22`)
  generates the spoken word in the same script it was stored in, so it never exercises this case.
- Leak scenario: the family types the word as `neelam` during setup. The station listens with
  `hi-IN`, and Chrome's Hindi recogniser writes Devanagari, so the elder's "नीलम" reaches the
  pipeline as `mera shabd नीलम है`. The mask does nothing to it. The text passes redaction (it is not
  a number), goes in the `/api/analyze` window to Groq, is stored in the room transcript and is shown on
  every séance. The same happens with a misheard spelling (`neelaam`) and with a two-word secret split
  across two finals (`blue` | `mango please`). Measured with `maskSecretWord` at `8c690b0`:
  `"mera shabd नीलम है"` is returned unchanged, as are `"neelaam"`, `"blue"` and `"mango please"` for
  secret `"blue mango"`. Only `"my word is neelam"` became `"my word is [WORD]"`. D34 says the
  mask exists so that a provider or a storage leak cannot hand scammers the word. On Hindi and Tamil
  stations, the main users, that protection mostly does not apply. The setup copy says "Keen never
  says it aloud and never sends it anywhere" (`setup.secret.body`), and PRIVACY.md:77-78 says it
  "cannot reach a model or a séance". On Hindi and Tamil stations neither is true.
- Fix (smallest that closes the common case):
  1. In the secret-word step, store up to three spellings: what the family typed, plus "how it is
     written in Hindi" and "in Tamil" (optional fields). Mask every spelling.
  2. Mask with a per-token edit distance of 1 for words of 5 letters or more.
  3. For multi-word secrets, hold a final back while it ends with a prefix of the secret, using the
     same `holdback.ts` path.
  4. Fail closed: if `getSecret()` rejects, do not release text until it has been retried once.
     Show the store error the way other store errors are shown.
  5. Add P36 cases for a cross-script spelling, a one-letter misspelling and a split secret.
  6. Until this ships, change `setup.secret.body` and PRIVACY.md:77-78 to say the word is hidden only
     when it is heard exactly as typed.

### MEDIUM

**M1. On Hindi and Tamil stations the production consent screen is in English. PRIVACY.md says it is
in Hindi or Tamil.**
- Where: `apps/web/src/locales/pending.json` lists all 9 `hi.consent.*` and all 9 `ta.consent.*`
  keys. `apps/web/vite/pending-strip.ts:22-30` drops pending strings from the build unless
  `VITE_SHOW_PENDING=true`, and `.env.example` sets it to `false`. PRIVACY.md:23.
- Scenario: a Hindi-only parent opens the station. The consent text (what goes to Google and to Groq,
  "use only on calls you are part of", local law) appears in English with a fallback mark. Agreement
  from someone who cannot read the screen is not informed consent, and the safety rules require the
  consent screen before the first listen.
- Fix: put the 18 consent strings first in the owner's fluent review and clear them from
  `pending.json`. Until then, change PRIVACY.md:23 to "in English; Hindi and Tamil after review".

**M2. When the keen plays the family's recorded voice, the caller hears it too, and nothing tells the
family.**
- Where: `apps/web/src/station/effects.ts:68-82` plays `family.keen` through the station speaker.
  By design the station sits beside a phone on speaker. Copy: `setup.record.why` ("Your parent will
  hear this… never uploaded"); PRIVACY.md:79-80.
- Scenario: at stage 5 on a "relative in trouble" call, the station plays "It's me. Please hang up
  now…" in the son's voice. The scammer's line picks it up and can record a clean sample of the
  relative's voice, which helps voice-clone attacks on the same family. Recognition is paused during
  playback (`station/core/station-step.ts:115-116`), so the clip is not transcribed. The exposure is
  to the caller.
- Fix: add one line to `setup.record.why` and PRIVACY.md: "The caller may hear this message too. Keep
  it short and don't say names." Suggest a script without names (the current suggested words have
  none, which is good). Optionally, offer to play the clip only after the user has moved the phone
  away from the station.

**M3. Workers Logs is on, and whether its invocation logs keep request headers is still unverified.
Tokens travel in headers.**
- Where: `apps/worker/wrangler.jsonc:7` (`"observability": { "enabled": true }`, no
  `logs.invocation_logs` setting). Station and guardian tokens travel in `Authorization` and
  `Sec-WebSocket-Protocol` (`routes/ws.ts:21-28`, `routes/seance.ts:17`). PRIVACY.md:69-71 lists this as
  open. It is the same item as P1 in the earlier audit.
- Scenario: if invocation logs record those headers, anyone with dashboard log access can replay a
  live guardian token for up to 60 minutes and read the redacted transcript.
- Fix: the owner opens one `/api/analyze` and one `/ws/sessions/:id` entry in the dashboard. If a token
  value appears, set `"observability": { "enabled": true, "logs": { "invocation_logs": false } }` and
  run `pnpm --filter @keen/worker run types`.

**M4. PRIVACY.md is wrong in several places (listed in the claims table below).**
- The false statements are about the secret word (H1), consent language (M1), "no call time" (L4),
  "closed set of fields" (L6) and "stores no audio" (L7). The fix for each is in its own finding.

### LOW

| # | Finding | Where | Scenario | Fix |
|---|---|---|---|---|
| L1 | The consent screen does not say that paired family members see the redacted transcript live, or that it is held in Cloudflare for up to 60 minutes. | `apps/web/src/locales/en.json` `consent.*`; PRIVACY.md:17 does say it | The elder agrees to "redacted text goes to an AI model" without knowing that family can read the call. | Add `consent.family`: "If family are paired, they can read the hidden-number text of the call while it lasts." |
| L2 | The `/spike` route ships in production with no consent gate. It shows unredacted live transcripts and copies them to the clipboard on a tap. | `apps/web/src/App.tsx:31-37`; `spike/useCopyLog.ts:13`; `spike/events.ts:38-44` | Someone who finds `/spike` runs Web Speech (Google) without the consent screen and can paste raw call text, with numbers, into another app. | Serve `/spike` only when `import.meta.env.DEV`, or wrap it in `ConsentGate` and run `redact` on copied text. |
| L3 | If both the wipe-pending marker write and `deleteAll()` fail, the retry alarm revives the room (the old M3 path). After that no alarm is set at all, so the transcript is never deleted, even after 60 minutes. | `room/effects.ts:32-46`; `room/core.ts:42-45` (alarm with no marker and `now < expiresAt` runs `windowEnd`); `room/core.ts:62-67` (no `set_alarm` when `nextAlarmAt` is unchanged) | A storage outage during `end_session` makes both writes fail. The room is live again and a guardian token can reconnect until it expires. The storage stays until the station's next call replaces it. For a demo room, it stays forever. | In `alarmEffect`, always emit `set_alarm` at `nextAlarmAt(next)` for an `alarm` event that leaves a live session, so the expiry wipe is always scheduled. Add a test where the marker and the delete both throw. |
| L4 | D1 keeps call times and raw session IDs. PRIVACY.md:61-62 says "no call time". | `limits/policy.ts:28,33` (`sess-min:<sessionId>` with a minute `window_start`; `calls:<sessionId>` with `expires_at = now + 2 days` to the millisecond); `telemetry/writer.ts:14` (`ts` in ms) | From D1 alone you can tell when each live call made model calls, to the minute, and group them by session for 2 days. Nothing links them to a station in D1. | Key both counters with `sessionSubject(key, sessionId)`, as the graveyard does. Round telemetry `ts` to the hour, or change the PRIVACY.md sentence to "no call time tied to a station". |
| L5 | During a call the room stores the paired guardians' Telegram chat IDs and the station nickname. PRIVACY.md:44 lists only "redacted lines and the call state". | `room/storage.ts:21-29` | None beyond the session: they are deleted with the room. It is a disclosure gap. | Add "the paired family members' Telegram chat IDs, for this call only" to PRIVACY.md:44. |
| L6 | 14 `console.*` calls still bypass `log()`, so PRIVACY.md:66-67 ("closed set of fields") is not literally true. All are content-free: fields `check`, `reason`, `id` (random tombstone ID), `method` and `status`. | `ai/analyze-input.ts:20`; `ai/analyze-service.ts:34,43,51,59`; `graveyard/repo.ts:43`; `routes/sessions.ts:30`; `routes/telegram.ts:38`; `telegram/client.ts:18` (used at `:32,:35`); `telemetry/writer.ts:18` | A later edit to one of these calls adds a field that holds text, and no schema stops it. | Move them to `log()` (T3.2). `telegram/client.ts` should take a `LogSink`. Remove the matching entries from `scripts/boundaries-allow.json`. |
| L7 | "Keen stores no audio" (PRIVACY.md:173,178; `consent.no_audio`) is contradicted by the family recording kept in IndexedDB (PRIVACY.md:33). | `private/store.ts:1-2` | A reader takes "no audio" literally. | Say "Keen stores no call audio. The only audio it keeps is the family message you record, on this device." |
| L8 | The séance's own sessionStorage state (`keen.seance.state.<id>`: stage, last hang-up time, acked alert IDs) is not listed under "On a guardian's device". | `seance/core/persist.ts:5-12,25` | None. Numbers only. | Add it to PRIVACY.md:39-40. |
| L9 | The red-team agent may read `apps/worker/.dev.vars` and `private/**`, and it writes committed files. | `.kiro/agents/red-team-scammer.json` (`permissions.rules`: `fs_read` is denied only for `packages/corpus/data/**` other than train) | A prompt-injected or careless run copies a secret or private plan text into a candidate file. `secret-scan` and the secret-guard hook catch key patterns but not prose from `private/`. | Add `fs_read` deny for `apps/worker/.dev.vars`, `**/.env*`, `private/**` and `.wrangler/**`. |
| L10 | Removing a station during a live call deletes D1 rows and drops guardians from the room, but leaves that call's transcript in the room until its 60-minute alarm. | `routes/stations.ts:64-70`; `stations/service.ts:36-37` | Within the 60-minute rule, but "Remove this station" suggests everything is gone. | After `deleteStation`, end the live room (`rooms.init` replacement or a new `end` RPC that runs `endEffects`). |

## PRIVACY.md claim → verified / wrong / unverifiable

| Line | Claim | Status | Evidence |
|---|---|---|---|
| 7 | Only for calls you are part of; local law; not legal advice | verified | `consent.own_calls`, `consent.local_law`, `consent.not_legal` |
| 14 | Speech to text in the browser's own service; Keen never receives audio | verified (Keen side); vendor side unverifiable | No call-audio path; `getUserMedia` only in `private/browser.ts:12` (setup recording) |
| 15 | Mask, redaction and engine run on the station | verified | `station/runtime.ts:250-253`, `pipeline/holdback.ts` |
| 16 | Model sees the redacted last six utterances | verified | `pipeline/window.ts:3`, `runtime.ts:233-238`, `ai/analyze-input.ts:75-78` |
| 16 | Workers AI if Groq is busy | verified | `ai/providers.ts:12-17`, `ai/router.ts` |
| 17 | Room sees redacted text, the stage and the risk | verified (also keys and signal types) | `room-messages.ts:16-27` |
| 18 | Telegram sees nickname, stage, plain label, séance link | verified (plus a callback with session ID + gid) | `telegram/taar.ts:13-26` |
| 20 | Worker redacts again before the model and before the room stores | verified | `analyze-input.ts:75-78`; `room/messages.ts:31-38` |
| 21 | Model only proposes closed-list signals | verified | `AnalyzeResponseSchema`; rule engine sets stage |
| 23 | Consent screen in English, Hindi or Tamil | **wrong** in the production build | M1 |
| 29 | localStorage: settings, setup status, station credential | verified | `settings/station-data.ts:10` |
| 30-32 | sessionStorage: stage, cut-in and keen flags; no transcript, no engine state | verified (also holds the session ID) | `station/core/persist.ts:8-15` |
| 33 | Secret word and recording in IndexedDB | verified | `private/store.ts` |
| 37-38 | Guardian: viewer settings and guardian key; Unpair removes the key | verified | `seance/ui/UnpairBrowser.tsx:23-28` |
| 39-40 | Live séance token in sessionStorage; demo in memory; token stripped from the address bar | verified (incomplete, L8) | `seance/token-store.ts:14-26`; `seance-controller.ts:100` |
| 44 | Room keeps the latest 50 lines (≤500 chars) and call state | verified (incomplete, L5) | `room/storage.ts:35`; `room/messages.ts:34,37` |
| 45-46 | Deletes all at call end or at the alarm 60 minutes after creation | verified | `routes/sessions.ts:14,23`; `room/alerts.ts:19-21`; `room/core.ts:42-45`; `lifecycle.ts:87-93` |
| 46-48 | If the delete fails: marker first, nobody can connect, retry every 60 s | verified, with a double-failure gap (L3) | `room/effects.ts:32-46`; `session-room.ts:50-51`; `core.ts:43` |
| 54 | `stations` columns | verified | `0003_stations.sql:3-8`; `nickname.ts:4-14` |
| 55 | `guardians` columns; chat ID only for Telegram | verified | `0003_stations.sql:10-19` |
| 56 | `pairing_codes` deleted daily after expiry | verified | `limits/cleanup.ts:10-12`; `index.ts:16` |
| 57 | `rate_limits` keyed by session ID or IP HMAC; deleted after window or 2 days | verified | `limits/policy.ts:16-38`; `client-key.ts:10-15`; `cleanup.ts:3-6` |
| 58 | `telemetry` fields; kept; no content | verified | `0001_telemetry.sql`; `telemetry/rows.ts` |
| 59 | `tombstones` keys only; pending deleted after 30 days | verified | `0004_tombstones.sql`; `graveyard/cleanup.ts:5-10` |
| 61-62 | D1 holds no transcript, caller number or name, no station-tied session ID | verified | migrations 0001–0004 |
| 61-62 | …and no call time | **wrong** | L4 |
| 66-67 | Logs use a closed set of fields | **wrong** (content-free, but 14 calls bypass the schema) | L6 |
| 67 | Logs never hold caller text, tokens or bodies | verified in code | every `console.*` and `log()` call read; `policy/unhandled.ts:10-15` |
| 69-71 | Workers Logs headers not yet checked | unverifiable (still open) | M3 |
| 75-76 | No audio sent anywhere Keen controls | verified | as line 14 |
| 77-78 | Secret word masked before any processing… | verified for the exact spelling | `runtime.ts:250` |
| 77-78 | …so it cannot reach a model or a séance even if said near the station | **wrong** | H1 |
| 79-80 | Recording made and played on the station, never uploaded | verified (caller can hear it, M2) | `effects.ts:71-82`; no upload path |
| 82 | Replay never opens the private store | verified | `useReplay.ts:75`; `useStationRuntime.ts:185` |
| 86-89 | Taar content; token in fragment; valid until call end or 60 minutes | verified | `send-taar.ts:10-16`; `routes/ws.ts:48-49` (410 after end) |
| 91 | Chat ID kept only while paired, never logged | verified (also in room state during a call, L5) | `telegram.ts:33-43`; no log carries `chatId` |
| 92 | Replay never sends Telegram | verified | `sessions.ts:48`; `alerts.ts:28` |
| 96-104 | Provider list and what each receives | verified (Keen side); provider terms unverifiable | as above |
| 108-111 | Unpair in /settings deletes the row and removes the guardian from the live call | verified | `routes/stations.ts:55-62`; `stations/service.ts:36-40` |
| 112-114 | `/stop` unpairs every station for the chat | verified | `routes/telegram.ts:33-43` |
| 115-118 | Unpair browser; nothing changes if the service is unreachable | verified | `UnpairBrowser.tsx:23-28` |
| 119-123 | Delete recording or word from /settings | verified (screens present; not run on a device) | `settings/RecordingSection.tsx`, `setup/SecretWordSettings.tsx:51-52` |
| 124-130 | Remove station: server first, then device; guardian side untouched | verified (room transcript remains until expiry, L10) | `settings/RemoveStation.tsx:31-33`; `station-data.ts:53-63` |
| 133-135 | Telemetry and counters hold no content and are not tied to a station | verified | L4 notes raw session IDs |
| 138-146 | One redaction function; `[NUM]`, `[CARD]` (Luhn), `[UPI]`, `[EMAIL]`, `[PAN]`, `[IFSC]`; scripts and spoken digits | verified | `engine/src/redaction/runs.ts:42-63`; 172 redaction tests pass |
| 143-144, 150-154 | Split runs: station joins; Worker checks against the last 5 lines and fixes storage; ≤5 digits reach a watcher first | verified | `holdback.ts:24,50-66`; `room/messages.ts:29-38` |
| 159-172 | What redaction does not catch | consistent with code; not exhaustively tested | `lexicon/redaction.json` `"review": "pending"` |
| 173, 178 | Keen stores no audio | **wrong as worded** | L7 |
| 177-185 | Honest limits and help | verified | text present |

## Checked and sound
- Interim recogniser text never leaves `recognizer.ts`. Only finals reach `onFinal`.
- Recognition pauses for every station speech job except the tone, so cut-in lines and the family
  clip are not transcribed (`station-step.ts:115-116`).
- The secret word is read only for `has` at keen time (`effects.ts:74-76`). It is never spoken or sent.
- Nothing posts a Blob, `FormData` or a beacon. There is no `BroadcastChannel` or `postMessage`
  (`git grep`).
- No chat ID is sent to any client: station reads return `{ gid, channel, createdAt }` only
  (`routes/stations.ts:36`), and presence messages carry no chat ID (`room/lifecycle.ts:11-16`).
- The public `/api/lab` returns aggregates only (`telemetry/summary.ts:28-38`).
- CSP `connect-src 'self'` and `default-src 'none'` (`apps/web/public/_headers`).
- `.dev.vars` is ignored (`.gitignore:16`). Nothing under `/private/` is tracked. `secret-scan` is clean.

## Not covered
- What Google (Web Speech), Groq, Cloudflare (Workers AI, Workers Logs, DO, D1) and Telegram keep.
- The live deployment and the dashboard settings (M3).
- Device tests: Chrome `hi-IN` and `ta-IN` output script (H1 relies on the documented Devanagari
  and Tamil output of those recognisers, not on a device run here).
- `apps/worker/test/switchboard/do/wipe.test.ts` needs the Workers pool and did not run.

## Verdict
**Not ready to call private as documented.** No data leaks to anyone outside Keen's providers, and
the redaction, room-wipe and Telegram paths hold. H1 should be fixed, or its claims withdrawn, before
release. On Hindi and Tamil stations the secret-word protection that D34 and the setup copy promise
mostly does not work. M1 and M2 are copy and review work. M3 needs one dashboard check by the owner.
The Low items are small. L3 and L4 are code changes of a few lines each.

## Fixes (29 Nov 2026)

Builder run after the audit. Commit hashes are on `main`. Verified at the end: `pnpm test` (all packages), `pnpm typecheck`, `pnpm check-size`,
`pnpm check-boundaries`, `pnpm check-locales`, `pnpm check-csp`, `pnpm check-dist-pending`, `pnpm secret-scan`, `pnpm build`, and Playwright
(181 passed, 10 skipped).

| Finding | Status | Commit | What changed |
|---|---|---|---|
| H1 secret-word mask | Fixed, with limits | `a0ea52b` spec, `e3d1d93` fix | Up to three spellings in one IndexedDB record (an older single-spelling record reads unchanged). Matching: NFC, case-fold, Latin accents folded, one edit from 5 letters, whole words in any script, and a consonant-skeleton key so `neelam`, `नीलम` and `நீலம்` match. A two-word secret split across finals is held back and masked together. The station releases no text while the word is loading or unreadable (retry once, then every 15 s) and says so. A damaged record is an error, not "no secret". P36 extended with four cases that failed on the old code (counterexamples in `docs/KIRO_LOG.md`). |
| M1 consent text in English on hi and ta | Docs only | `7fa01c5` | PRIVACY.md now says the Hindi and Tamil consent text awaits review and English shows until then. The 18 strings stay pending: that review is the owner's. |
| M2 caller hears the family recording | Fixed | `e3d1d93` (copy), `7fa01c5` (docs) | `setup.record.why` says the caller may hear it and to keep it short without names (hi and ta drafts pending). PRIVACY.md says the same. |
| M3 Workers Logs headers | Open, owner | none | Needs the dashboard check (`ops-hardening` 3.3). |
| M4 wrong PRIVACY.md claims | Fixed | `7fa01c5` | Consent languages, D1 times, logs, secret word, audio wording, honest limits. |
| L1 consent omits that family read the text | Fixed | `6b5b319` | New `consent.family` statement (hi and ta drafts pending). |
| L2 `/spike` in production | Fixed | `6b5b319` | Served only when `import.meta.env.DEV`; a test covers the production case. |
| L3 double wipe failure leaves no alarm | Fixed | `3d4666d` | An `alarm` event that leaves a live session always sets the next alarm. |
| L4 D1 keeps call times and raw session IDs | Docs only | `7fa01c5` | PRIVACY.md describes the `rate_limits` windows, the 2-day session counter and the millisecond `telemetry.ts`. Hashing the session key and rounding `ts` are not done (a schema and test change larger than a small fix). |
| L5 room holds chat IDs and nickname | Fixed (docs) | `7fa01c5` | Added to PRIVACY.md. |
| L6 14 `console.*` calls | Fixed | `030ce71` | All go through `log()`; new closed event `tombstone_bad_row` with a random `id` field; the 10 allowlist entries are gone; `log-sites.test.ts` fails on any `console.` outside `log.ts`. |
| L7 "stores no audio" | Fixed | `e3d1d93` (`consent.no_audio`), `7fa01c5` (PRIVACY.md, README) | Now "no call audio; the only audio kept is the family message, on this device" (hi and ta drafts pending). `.kiro/steering/product.md:68` still has the old sentence; steering is the owner's file. |
| L8 séance sessionStorage state | Fixed (docs) | `7fa01c5` | Added to PRIVACY.md. |
| L9 red-team agent can read secrets | Fixed | `97227bf` | `fs_read` deny for `apps/worker/.dev.vars`, `**/.env*`, `private/**`, `.wrangler/**`. |
| L10 removing a station leaves the live room | Open | none | Needs a new room RPC that runs `endEffects`; more than a small fix. |
