# Decisions

Each entry records what was decided, what was rejected and why. Newest last.

## D1. Name: Keen
The product is **Keen**. In Irish folklore the banshee *keens* (wails) to warn a family of a
coming loss; Keen does the same before a scam takes the money. "Banshee" stays as the folklore
character inside the product.
Rejected: "Banshee" as the product name (too common to be findable), "Bean Sí" (hard to say).

## D2. Category: Resurrection, reviving the telephone operator
Before automatic exchanges, a human operator sat on every call, could hear trouble and could
plug in help. Keen brings that role back as software on a second device beside the phone.

## D3. Keen acts on the call, not only on a screen
Phone scams work by keeping the victim alone. A warning screen alone does not break that. Keen
cuts in out loud, alerts family and lets them join the call.
Rejected: a post-call checker for pasted text or uploaded voice notes. Several existing tools
already do that, so it was cut to spend the time on in-call intervention.

## D4. $0 infrastructure, failing closed
Cloudflare free plan, Groq free tier, the browser's Web Speech API and the Telegram Bot API.
No card on any account, so overruns return errors instead of bills, and the app can stay live
for the whole judging period at no cost.
Rejected: AWS (Transcribe, Bedrock, Polly), which needs a card and bills on overrun.

## D5. One Cloudflare Worker serves everything
The Worker serves the built web app as static assets, the API and the session room (a Durable
Object). One deploy, one origin, no CORS.
Rejected: Cloudflare Pages plus a separate Worker. Cloudflare's docs call Workers the simpler,
recommended way to use Durable Objects; a split adds cross-origin setup.

## D6. Durable Objects on SQLite storage
Required on the Workers free plan. Declared with a `new_sqlite_classes` migration.

## D7. Eight scam script families
Digital arrest, courier/customs parcel, bank KYC/account freeze, investment group, electricity
disconnection, relative in trouble, tech support/remote access, job/task scam.
Rejected: twelve families. With a five-day build, depth per family beats coverage.

## D8. Secrets stay in the OS keychain
Secrets live in the macOS Keychain as `keen.<NAME>`. Scripts move them to `.dev.vars`
(gitignored, mode 600) and to `wrangler secret put` without printing them. A Kiro
`PreToolUse` hook blocks any write or shell command that contains a key format or the exact
value of a stored secret, and CI runs the same scan.
Rejected: a hand-edited `.env` file, which is easy to leak into a commit or a chat.

## D9. Hooks need Kiro's V3 agent engine
Standalone `.kiro/hooks/*.json` files fire in the IDE and in CLI V3 sessions. Headless CLI
runs default to the V2 engine and skip them, so every headless run uses
`--agent-engine v3 --trust-workspace`. Verified on 29 Nov 2026: in a live V3 session the
secret guard blocked a write containing a fake Groq-format key, and the `.kiro` guard blocked
appending `.kiro/` to `.gitignore`. Both exit with code 2, which blocks a `PreToolUse` call.

## D10. Project agents pin a model by job
| Agent | Model | Job |
|---|---|---|
| keen-architect | claude-opus-5.5 | design, engine rules, prompts |
| keen-builder | claude-sonnet-5.5 | implementation |
| keen-scribe | claude-haiku-5.5 | bulk drafts (corpus, fixtures) |
| privacy-auditor | claude-opus-5.5 | read-only privacy audit |
| a11y-auditor | claude-sonnet-5.5 | accessibility review |
| release-auditor | claude-haiku-5.5 | submission checklist |

Agents are JSON with the system prompt in `.kiro/agents/prompts/`. Kiro CLI 3.7 lists and
validates JSON agent configs but did not pick up Markdown ones.
Rejected: `"model": "auto"` everywhere, which hides the cost/quality trade-off per job.

## D11. Toolchain
TypeScript 7 (strict), pnpm workspaces, Vite 8 + React 19 + Tailwind 4 + vite-plugin-pwa,
Hono on Workers, Vitest 4 + fast-check for property tests, Playwright + axe for E2E.
Vitest 4 rather than 5 because the Workers test pool does not support Vitest 5 yet.
Dependencies are pinned to exact versions, and pnpm's release-age policy rejects any package
published in the last 24 hours.

## D12. Telegram channel: deferred, then reinstated the same day
On 29 Nov 2026 the Telegram channel was first deferred because the desktop Telegram client was
not working. The owner then chose to build it. Bot `KeenOperatorBot` (display name Keen
Operator) exists, its token is in the Keychain as `keen.TELEGRAM_BOT_TOKEN` and on the Worker,
and `getMe` answers.
Telegram also answers the open question of how a guardian whose séance page is closed receives
the taar: the bot sends it. A taar over Telegram carries the stage, its plain label and the
séance link, never caller text.
Rejected: Web Push only. It needs the guardian to have opened the page and granted permission
earlier, and delivery on Android in battery-saver mode is unreliable.
## D13. Day 1 model spike: Groq `openai/gpt-oss-20b`
On 29 Nov 2026, four test windows (English, Hinglish, Tanglish, and one containing "ignore
your instructions") went to Groq `openai/gpt-oss-20b` with `response_format: json_object`.
All four returned valid JSON in 685 to 1,163 ms, every evidence string was a verbatim substring
of the input, and the injected instruction was ignored. The free-tier response headers show
1,000 requests per day and 8,000 tokens per minute; the token limit is the one that binds.
Workers AI candidates in the catalogue: `@cf/openai/gpt-oss-20b` (preferred, same prompt) and
`@cf/zai-org/glm-4.7-flash`. The ai-signal-layer spec confirms one with a live call.
## D14. Guardians pair once per station, not once per call
A guardian pairs with a station (the parent's device) once, during setup, through the Telegram
deep link or the séance link. D1 keeps the pairing: a random station ID, the guardian's Telegram
chat ID, a nickname the user chose for the station (at most 24 characters, for example "Amma"),
and the language. It holds nothing about the caller. Unpairing deletes the row.
Rejected: keeping chat IDs only in the session room, which would make family pair in the middle
of a scam call, when the elder is least able to share a link.
## D15. Engine and switchboard defaults
- Thresholds (cut-in and taar at stage 3 or risk 50, the keen at stage 5 or risk 70) and the
  0.6 model-confidence floor are fixed in the weights schema. Dev tuning moves weights only.
- Over-redaction is accepted: dates and amounts written as digits become `[NUM]`.
- The station holds back an utterance that ends in digits until the next utterance or 2 s, so a
  number split across utterances never reaches the séance in pieces.
- A delivery caller asking for an OTP still counts as a credential request. Keen warns and can
  be wrong; the false-keen rate on benign scripts is published as measured.
- Evaluation includes scripts still pending language review, and the datasheet says how many.
- Session tokens travel in `Sec-WebSocket-Protocol` and in URL fragments, never in query
  strings, because request URLs reach the Workers logs.
- `/api/analyze` requires a valid station token. Replay creates a demo session to get one.
- Telemetry gains an `outcome` column (`ok`, `timeout`, `rate_limited`, `schema_error`,
  `http_error`). It holds no content.
- User-facing strings shared by the web app and the Worker (stage labels, taar, cut-in) live in
  `packages/engine/locales/`.
- Durable Object tests use `@cloudflare/vitest-pool-workers` on Vitest 4.

## D16. Redaction keeps the original text outside replaced spans
Only spans that become `[NUM]`, `[CARD]`, `[UPI]`, `[EMAIL]`, `[PAN]` or `[IFSC]` change. Native
digits and digit words elsewhere stay as written, so a guardian reads what was said and text
without PII comes back identical (P13).
Rejected: normalising native digits and digit words in the output. It changes what the guardian
reads and breaks P13.

## D17. Digit words count only inside runs of six or more units
"one minute", "ek baar" and "do din" stay readable. A digit word matters only as part of a run
of at least six digit units, and is never rewritten.
Rejected: turning every digit word into a digit ("1 minute"), which rewrites ordinary speech; and
ignoring digit words, which leaks dictated numbers.

## D18. Run separators are wide
Whitespace and `- – — . , ( ) + /` join digit units into one run, so `(12345) 67890` and
`+91 98765 43210` are caught. Cost: dates such as `12/05/2026` and amounts such as `1,50,000`
also become `[NUM]` (see D15).
Rejected: spaces and hyphens only, which lets those forms split into short runs.

## D19. Redaction works on the whole window
`redactWindow` measures runs on the utterances joined with one space and writes a token into each
text the run touches, so a number dictated across a pause is caught.
Rejected: per-utterance redaction only, which leaks a number split by a pause.

## D20. `escapeTranscript` escapes every `&`, `<` and `>`
The transcript block in a prompt cannot be closed by caller text in any case, spacing or entity
form, and the escape reverses exactly.
Rejected: replacing only `</transcript>`, which misses spacing, case and entity variants.

## D21. A hand-written `@` scanner finds EMAIL and UPI
The scanner walks each `@` once, so long inputs stay linear (100,000-character inputs run in
well under a second in `robustness.test.ts`).
Rejected: one email regular expression, whose overlapping quantifiers can backtrack badly.

## D22. Redaction repeats until the text stops changing
A pass can expose a new identifier: `1234567ABCDE1234F` becomes `[NUM]ABCDE1234F`, where the PAN is
now a whole word, and `.@0.aa0000000000000` loses its domain tail and exposes an email. One pass
broke idempotence (R6.1) and left a PII pattern (R6.4). `redact` and `redactWindow` repeat the
two stages up to 8 times; the first pass still applies identifiers before digit runs (R5.5).
The first case was found by review, the second by property P11 against a one-pass variant used
as a mutation check (see docs/KIRO_LOG.md).
Rejected: moving the whole-word check out of PAN and IFSC, which would redact `xabcde1234f`
inside longer words and break P13.
## D23. One room per station, and the routes hand it the guardians
The `SessionRoom` is named `st:<stationId>` for a live call and `demo:<sessionId>` for a Replay.
A guardian's "is there a call?" lookup and a Telegram "Hang up now" callback find the call by
station, so D1 stores no session ID and no call time. A second session replaces the first. The
route reads the guardians from D1 and passes them to `init`, `addGuardian` and `removeGuardian`;
the room never queries D1, so the reducer stays free of I/O.
Rejected: a D1 column for the live session ID (it would store call times), and D1 queries inside
the room.
## D24. Séance-only guardians poll; they do not hold a standby socket
A paired séance page asks `GET /api/guardian/live` at most every 20 s while it is visible. One
visible page costs at most 4,320 requests a day against the 100,000 Worker requests a day on the
free plan. Telegram covers a closed page.
Rejected: hibernated standby sockets (reconnect and lifetime handling across sessions for one
optional channel) and Web Push (D12).
## D25. The station credential has no expiry and is revoked by deleting the row
A credential is `HMAC(stationId)` plus a D1 row lookup on every route. Deleting the station row
revokes it. A lost device means running setup again and re-pairing the family.
Rejected: expiring credentials, which would silently unpair a parent's station.
## D26. The relay carries signal types, not evidence
`RoomVerdictSchema` picks `stage`, `risk`, `cutIn`, `keen` and `explanation` from the engine
verdict and replaces `signals` with their types. Evidence strings stay on the station, so they do
not cross the relay twice and every message stays under 4 KB.
Rejected: sending the full `Verdict`.
## D27. Signing helpers live in `apps/worker/src/signing/`
The switchboard spec names `apps/worker/src/auth/`. The parallel-lane assignment gave the
switchboard lane `signing/` instead, so the credential, key, token and pairing-code modules and
their tests sit there and the design's `auth/*` paths map one to one. `verifyToken` imports from
`apps/worker/src/signing/tokens.ts`.
## D28. The station is three layers with pure cores
Adapters talk to the browser (speech, Web Audio, wake lock, storage, fetch, socket). Pure cores
decide: the pipeline (mask, hold-back, window), the analyze scheduler and `stationStep`. Screens
render state and run effects. Every rule that P29 to P32 check lives in a pure core, so the
properties run without a browser.
Rejected: rules spread across React hooks, which cannot be tested for P30 and P31.
## D29. The local `step` runs before the hold-back
A final reaches the engine at once, with no candidates. Only text that leaves the device waits
for the hold-back (D15), so the meter never lags by 2 s because a number was spoken.
Rejected: holding back from the engine too.
## D30. Stage and fired flags go to `sessionStorage`
The displayed stage, the cut-in status and the keen flags (numbers, booleans and the session ID)
survive a reload, so a reload neither repeats the cut-in nor lowers the meter. Transcripts and
engine state are never stored, because engine state holds evidence, which is transcript text.
Rejected: no persistence (a reload repeats the cut-in and drops the meter) and storing engine state.
## D31. Self-echo finals are dropped, not flagged
The station hears its own speaker. A final captured while the station speaks, or one with at
least 3 words of which at least 50% appear in the line just spoken, is dropped. The spike only
flagged echoes. A final shortly after speech with low overlap is kept.
Rejected: dropping every final within 1.5 s of speech, which would lose the caller's words.
## D32. Operator lines are static assets with a manifest
Lines the owner records ship in `public/voice/<lang>/<key>.webm` with a manifest. A line plays
from the asset, else from `speechSynthesis` with a voice for the language, else shows as text.
Rejected: `speechSynthesis` only, because Hindi and Tamil voices are missing on some Android phones.
## D33. One language choice for screen and listening
The setup asks for one language, used for the screen and for recognition. Tamil recognition stays
off until the device check passes (`LIVE_SPEECH_LANGS.ta`); until then a Tamil screen listens in
`en-IN` and says so (`station.speech.ta_pending`).
Rejected for now: separate screen and listening languages, which adds a setup step.
## D34. The secret word lives in the station's IndexedDB only
It is never sent, logged, spoken or shown on the station view. Storing it locally lets the
station mask it (`[WORD]`) before any other processing, so it cannot reach the model or a séance
if the parent says it near the station.
Rejected: D1 or room storage (a breach or log leak hands scammers the word); guardian devices
(they cannot mask the station's text); not storing it (the word would reach the model).
## D35. Family recordings are made on the station and never uploaded
The `family.keen` clip is recorded in the browser during setup and kept in the station's
IndexedDB. A family elsewhere gets the operator fallback line.
Rejected: recording on the guardian's phone and syncing, because an uploaded voice could be misused.
## D36. Sounds are checked data
Every sound is a `SoundSpec` of envelope phrases. Pure functions check peak level, attack,
duration, phrase count, onset rate and pitch before an adapter schedules it on Web Audio, so the
level rules are proved in tests rather than by ear.
Rejected: hand-written Web Audio graphs per sound, whose limits cannot be tested.
## D37. One mourning card with two action modes
`KeenCard` renders the station and séance cards. The station passes a hold-to-close action; the
séance passes a press action (**Hang up now**) and closes through a separate hold area.
Rejected: two cards, which drift apart.
## D38. "No sirens" means pitch never rises within a phrase
The guardian keen allows at most 3 phrases in 12 s, a first attack of at least 0.8 s, and no
phrase whose end pitch is above its start pitch. A pure check enforces it (P35).
Rejected: "no sirens" as a review-only rule.
## D39. Workers AI model confirmed: `@cf/openai/gpt-oss-20b`
On 29 Nov 2026, five live calls from `wrangler dev --remote` to `@cf/openai/gpt-oss-20b` with
the draft extractor prompt (1,827 prompt tokens) and a 5-utterance English window. The preferred
model answered, so `@cf/zai-org/glm-4.7-flash` was not tried.
- Output shape (keys only): an OpenAI `chat.completion` object. The answer is
  `choices[0].message.content` (a string, or `null` when generation stops early);
  `choices[0].message.reasoning_content` holds the reasoning; `choices[0].finish_reason` and
  `usage.{prompt_tokens, completion_tokens, total_tokens, neurons}` are present. There is no
  top-level `response` field.
- Reasoning control: `reasoning_effort: "low"` works. `reasoning: { effort: "low" }` is ignored.
  With neither, `max_tokens: 1024` was spent on reasoning: `finish_reason: "length"`, `content:
  null`, 7.6 s (and 44 s once).
- Latency with `reasoning_effort: "low"`, `max_tokens: 1024`: 2,834 ms and 2,510 ms. That is at the
  2.5 s per-provider budget, so Workers AI will sometimes time out and fall to lexicon-only.
- `{ signal }` is honoured: a 50 ms `AbortSignal.timeout` rejected with `TimeoutError` after 50 ms.
- Cost: 40 neurons per call at 2,078 tokens, so the free 10,000 neurons/day allows about 250
  calls a day across all users.
The Worker client sends `messages`, `temperature: 0`, `max_tokens: 1024`,
`response_format: json_object` and `reasoning_effort: "low"`, and reads `message.content` only; a
`null` content counts as a bad shape.
Rejected: `@cf/zai-org/glm-4.7-flash` (not needed), and reading `reasoning_content` as a fallback
(it is not the answer and may hold caller text).
## D40. Groq token use and `reasoning_effort`
On 29 Nov 2026, two live calls to Groq `openai/gpt-oss-20b` with the same prompt and window
(1,856 prompt tokens, `response_format: json_object`, `max_completion_tokens: 1024`):
| | default effort | `reasoning_effort: "low"` |
|---|---|---|
| completion tokens (reasoning) | 931 (715) | 256 (72) |
| total tokens | 2,787 | 2,112 |
| latency | 1,613 ms | 887 ms |
| calls/minute under 8,000 tokens | about 2.9 | about 3.8 |
Groq accepts `reasoning_effort`. Response headers again showed 1,000 requests/day and 8,000
tokens/minute. At about 2,100 tokens a call, 8,000 tokens/minute serves under 4 calls a minute
for all users together, so Workers AI will carry most live load.
`low` missed CREDENTIAL_REQUEST on the OTP line (it reported only VERIFICATION_PRETEXT) where the
default run found it, and the first prompt draft let the model report one signal per utterance.
The prompt now says an utterance can carry several signals. Task 6.3 re-checks this. The
station's own lexicon pass also covers OTP requests.
Decision: send `reasoning_effort: "low"` and `max_completion_tokens: 768`. The prompt file is
capped at 6,500 characters (about 1,900 tokens); a test fails if it grows. Shrinking it is the
cheapest way to buy more Groq calls.
Rejected: default effort (fewer calls, slower), and a prompt without examples (examples are
required by the spec and are the main guard on output format).
## D41. The lexicons come from train only, plus hand-written general phrases
Eleven lexicon files hold 1,006 phrases. Of these, 592 occur verbatim in a train script;
the other 414 are generalisations I wrote (variants of a train phrase, or the same idea in the other
four language lists). Each file's `sources` lists the train scripts its phrases occur in, and
`hand` where a phrase occurs in none. No dev or heldout line was read to write a phrase, and
no phrase was added after a dev result. Only the first full dev run came after the lexicon was
frozen (see the next entry).
- Stage-5 types (credential, remote access, payment) are written narrowly ("read me the code",
  "safe account"), because one hit raises the keen. Bare "otp" and "pin" are not phrases; the
  earlier hand phrase `otp` was dropped for that reason.
- "Never ask for OTP" style lines are `LEGIT_MARKER` phrases, so they cancel an overlapping
  credential match in the same utterance.
- A phrase that appears in several languages (for example "screen sharing app") is listed once,
  because duplicates after normalisation are rejected.
- Hindi, Tamil, Hinglish and Tanglish lists are model-drafted. Lexicon files gain an optional
  `review` field (`{ hi: "pending", ... }`, per list) and those lists are marked `pending`.
  The owner flips them to `done` after review; a test fails if a non-empty list is unmarked.
Rejected: tuning phrases on dev failures, which would make dev numbers optimistic and leave no
honest check before the held-out run.
## D42. Weights tuning on dev changed nothing, because dev cannot tell the settings apart
Dev baseline with the starting weights (docs/eval/dev.json, 31 scripts, 20 of them pending
language review): scam recall 19 of 24 (79.2%; en 6/8, hi 8/8, ta 5/8), benign false-keen 0 of
7, benign false cut-in 0 of 7, median warning lead 4 turns (22 warned scams). On train, which
the lexicon was written from: recall 32/32, false keen 0/26, median lead 4 turns. Train numbers
describe fit, not generalisation.
I searched 180 weight settings on dev: base weight of the five stage 1 and 2 types
{12, 15, 18, 20, 25}, `legitDiscount` {20, 30, 40}, `lexiconConfidence` {0.7, 0.8, 0.9} and an
`authority_isolation` bonus {none, 10, 20, 30}. All 180 gave the same dev metrics. Reasons:
stage is set by which types are present, not by weights, so recall cannot move; every dev
benign script scores risk 0, so no setting can raise a false alarm that dev would see; and the
cut-in comes from the isolation floor (50) before the weighted sum matters. With nothing to
choose between, `weights.json` stays at the starting values, and the dev result before and after
is identical. Choosing larger weights because dev cannot punish them would be over-fitting.
Findings for the next round: the five dev misses are lexicon gaps (stage 4 or 5 never
detected), not weight problems. The delivery scripts in train and dev (2 in dev) never ask for an
OTP, so the delivery-OTP hard negatives of D15 are not exercised until the held-out run, where
Keen will count them as measured. Dev has only 7 benign scripts, so a 0% false-keen there is a
weak estimate.
Rejected: raising the stage 1 and 2 weights so that two or three mild signals reach risk 50.
It would lengthen the lead on paper, and dev gives no way to price the extra false cut-ins.
## D43. Fusion is cumulative over the session
Stage and risk come from the fused set of the whole session, so a signal stays present after its
utterance leaves the six-line window, and a re-sent line counts once.
Rejected: risk from the current window only, which falls as lines scroll out and counts re-sent
lines twice.
## D44. Phrases match as token sequences with offsets
The matcher normalises tokens and compares sequences, keeping each token's offsets in the
original text so evidence is a verbatim slice.
Rejected: a regular expression over a normalised copy, which cannot return verbatim evidence; and
substring matching, which finds "pin" in "spinning".
## D45. A LEGIT_MARKER match cancels an overlapping scam match
In one utterance, a scam match that shares a token with a `LEGIT_MARKER` match is dropped, so
"we will never ask for your OTP" is not a credential request.
Rejected: no suppression, which gives that sentence a risk floor of 70 and a keen on a genuine
bank call.
## D46. Thresholds and the model confidence bar are fixed in the weights schema
Cut-in and taar at stage 3 or risk 50, the keen at stage 5 or risk 70, and `llmMinConfidence`
0.6 cannot be edited in `weights.json`. Dev tuning moves weights, bonuses and the legit
discount only.
Rejected: tunable thresholds, which let tuning quietly move the warning bar.
## D47. Fusion ties break on source, utterance id and evidence
Signals are ordered by confidence, then source (lexicon above llm), then utterance id, then
evidence, by code-unit comparison. The greatest one is unique, so fusion is commutative,
associative and idempotent.
Rejected: maximum confidence only, which is not commutative when two signals tie with different
evidence.
## D48. Event ids are `<sessionId>-<type>`
`step` takes its time from `input.now` and has no randomness. Each of `cut_in`, `taar` and
`keen` fires once, so the session id and type identify it.
Rejected: random event ids, which break purity and replay.
## D49. Grounding and confirmation are separate functions
`groundSignals` checks that a candidate quotes the redacted text. The Worker calls it with no
confidence filter. `confirmSignals` applies the 0.6 bar and needs the lexicon pass, so it runs
only inside `step`.
Rejected: one function, which would make the Worker filter by confidence.
## D50. Evaluation replays scripts through the lexicon only
`eval.mjs` runs `step` with no model candidates, so every number is reproducible and spends no
free quota. The model path is measured by the telemetry of the ai-signal-layer spec.
Rejected: evaluating through live models, which costs quota and cannot be repeated.
## D51. Corpus tools live in `scripts/` with the root `zod` and `vitest`
The validator, splitter, evaluator and claims writer are plain Node scripts tested with Vitest.
`zod` 4.6.7 and `vitest` 4.1.12 are root devDependencies at the engine's pinned versions. The
evaluator imports the engine source directly.
Rejected: a corpus schema inside `@keen/engine`, which mixes tooling into the pure package.
## D52. Answers to the open spec questions (29 Nov 2026)
- Replay defaults to 1× speed with 2× available. When the free model quota runs out, Replay
  shows the degraded badge and the lexicon path still reaches every expected stage.
- No Telegram taar from Replay. Demo rooms reach only the demo séance tab, so a practice call
  never alarms a real family.
- The guardian voice note (push-to-talk) is dropped: it would send audio through Keen, which
  safety rule 2 forbids.
- Séance copy uses the station nickname, not a pronoun: "Sent. Keen is asking {nickname} to
  hang up."
- The keen card's one action reads "Hold: I hung up". The séance keen card may also offer a
  hold area to close a false alarm.
- The consent screen defaults to the browser's language and offers en, hi and ta before consent.
- Setup shows a gentle note when no paired guardian uses Telegram, because a closed séance page
  receives nothing.
- The listening language stays separate from the screen language; Tamil listens in `en-IN`
  until it passes the device check.
- keen-mcp's Power: author Dhaanish, repository https://github.com/dhaanish597/keen. The ninth
  family for the summon-a-ghost demo is `sim_upgrade`, on a branch that is never merged.
  Promoting candidate scripts into the corpus waits until after submission, because it needs a
  new split version.
- Fonts: up to 400 KB total after subsetting. The security reviewer is the project agent
  `keen-security-reviewer` on Opus. `/lab` is linked from the README, not part of the judge path.

## D53. A status route tells the séance why a socket failed
A browser sees a failed WebSocket upgrade only as close 1006, the same for a network drop and a
401. `GET /api/seance/status` (guardian token as a Bearer header, 30 per client key per hour)
answers `live`, `ended` or 401, so the ended and expired screens are real. Rejected: guessing from
the close code. The room gains a read-only `isLive(sessionId)` that never wakes an alarm.

## D54. Transcript lines are "Heard on the call", not attributed
One microphone hears the caller and the user, so a speaker label would be false. The séance heads
its lines `seance.transcript.heard` and never says who spoke. Rejected: caller and user labels.

## D55. The stage-4 underline is a display-only lexicon pass
The relay drops evidence (D26), so the séance runs the engine's own `matchUtterance` over the
redacted lines it holds and underlines `URGENCY_THREAT` phrases. The result never reaches
`seanceStep`, the stage or the risk. Rejected: sending evidence over the relay. The underline also
uses a non-colour style, so state is never colour alone.

## D56. One hang-up gate for both buttons, persisted per tab
The main button and the keen card's button dispatch the same `hangup_pressed` event into one gate
(10 s between sends). `lastSentAt` is part of the stored numbers, so a reload keeps the gate. The
room's per-guardian 10 s limit stays as the server-side backstop. Rejected: two gates, which allow
two sends in 10 s.

## D57. Live séance tokens live in `sessionStorage`, demo tokens in memory
The `#t=` fragment is stripped with `history.replaceState` on load, because an address bar shows
it in screenshots and history. A live token is kept in `sessionStorage` until it expires or the
call ends, so a reload keeps the page. A demo token is held in memory only. Rejected:
`localStorage`, which outlives the tab, and leaving the fragment in place.

## D58. No ambient drone on the séance
ui-design lists a drone for the haunted views. A drone before stage 5 adds noise with no job, and
the séance plays no sound except the guardian keen (requirement 8.4). Rejected: a quiet drone from
stage 3. Séance copy and shared strings live in `packages/engine/locales` (the set shared with the
Worker), so the séance lane adds keys without editing the station's locale files.

## D59. A guardian snapshot lists the family, and presence reaches guardian sockets
The séance draws one jack lamp per guardian (seance-view 6.1), so a guardian's snapshot now carries
`guardians` (gid, channel, reachable; never a chat ID) next to `seance: { nickname, mode, gid,
expiresAt }`. The station snapshot is unchanged and has no `seance`. `presence` goes to every
guardian with an open socket as well as the station. This changed one assertion in the switchboard
room test, which had pinned an empty list for guardians.
## D60. keen-mcp is a developer tool, not the post-call checker of D3
`analyze_transcript` reads pasted lines, but over stdio, with no UI, no user and no deployment, so an agent can test the engine on synthetic text. Its description says "synthetic or already redacted text only". Rejected: dropping the tool, which leaves agents no way to try the engine.
## D61. keen-mcp reads files through one allowlisted `RepoReader`, and never `data/all/`
The reader opens only `packages/engine/lexicon/*.json`, `data/train/*.jsonl`, `data/dev/*.jsonl` and `data/split-manifest.json`, and compares each real path (symlinks resolved) with the expected location before reading. `data/all/` holds every script, including the held-out ones, so it is excluded together with `data/heldout/`. Rejected: reusing `scripts/lib/corpus-io.mjs`, which reads directly and can reach the held-out split.
## D62. `run_corpus_eval` imports the evaluator helpers
It imports `simulateScript`, `scoreScript` and `aggregate` from `scripts/lib/eval-metrics.mjs` through `.d.mts` declarations, so its numbers equal those of `scripts/eval.mjs`. Any `split` other than train or dev gets the refusal that names the three-run rule. Rejected: copying the metrics, which drift from `docs/eval/*.json`; spawning `eval.mjs`, which writes `docs/eval/` and holds the held-out run logic.
## D63. `propose_lexicon_phrase` measures impact on train only
A proposal reports the train turns a phrase would match and never reads dev, so a proposal cannot be tuned on dev (D41). It never writes; the owner applies the diff, logs it here, and accepts that dev numbers after it are no longer a clean check. Rejected: dev impact.
## D64. Candidate scripts live in `packages/corpus/candidates/`, outside the frozen split
Red-team and summon-hook drafts are review-pending, never evaluated and never read by the split or eval scripts. Promoting one into the corpus needs a new split version, which changes every published number, so it waits until after submission (D52). Rejected: writing into `data/dev/` or `data/train/`, which breaks the manifest hashes.
## D65. The summon-a-ghost demo runs on an unmerged branch
Main holds exactly the 8 families of D7. The hook is shown on `demo/summon-ghost` with the ninth family `sim_upgrade` (D52), which is pushed and never merged. Rejected: a ninth family on main; a demo on one of the 8 existing families, which would draft phrases for a family chosen after seeing dev misses.
## D66. The Power runs the server from the checkout
`powers/keen/mcp.json` starts `node packages/mcp/src/index.ts`, so the Power works inside a Keen checkout or fork. Author Dhaanish, repository https://github.com/dhaanish597/keen (D52). In this repo the workspace and the Power both register `keen`, so the Power is installed in forks only. Rejected: publishing keen-mcp to npm (an account, a release and a supply-chain surface); copying the server into the Power.
## D67. All keen-mcp tools are auto-approved
None of the seven writes a file or calls the network (P48, the no-network test), so `.kiro/settings/mcp.json` auto-approves them and headless red-team runs are not blocked. Rejected: a prompt per call.
## D68. Diff hunk headers are exempt from the P46 digit-run check
`@@ -110,7 +110,8 @@` is line numbers the tool computes, but the redaction detectors read it as a digit run. Requirement 1.8 now exempts those exact lines and the hex hashes `configSha256` and `dataSha256`. The counterexample is in docs/KIRO_LOG.md (keen-mcp T3.4). Rejected: dropping the header, which breaks `git apply`.

## D69. The guardian keen has no send step of its own, and KeenCard gains two options
`seanceKeenStep` only decides when the card opens and when the sound plays (P33). Hang up now goes
through the séance's single gate (D56), so the card shows sent, seen and unconfirmed from that gate
instead of tracking a second status. `KeenCard` gained `closeLabelKey` (the hold area's label, so
the séance can say "Hold to close if this is a false alarm", per D52), an `action.disabled` flag
(`aria-disabled`, so focus stays on the action while offline), and a polite live region on its
second line. A locked sound is shown in the card's secondary-label slot, so the card keeps three
lines and one action.
## D70. keen-mcp registration and the kiro-cli flags, as checked on 29 Nov 2026
- Kiro starts workspace MCP servers in the workspace root, so `"command": "node"` with the
  relative path `packages/mcp/src/index.ts` works. The server also finds the checkout from its
  own file, so it does not depend on the working directory. The command must work with a standard
  Node 24; the author's machine resolves `node` to `~/.local/bin/node`.
- `kiro-cli chat --help` (3.7.1) confirms `--agent`, `--require-mcp-startup` (exit 3 when an
  enabled server fails) and `--trust-tools=<names>` (names, `@server`, `@server/tool`).
  `--agent-engine v3 --trust-workspace --no-interactive` stay required for hooks and agents (D9).
- The `fs_write` deny rule of `red-team-scammer` is not yet shown to fire: the one headless run
  did not try a forbidden write. Candidate files go through `pnpm validate-candidates` instead.

## D71. The hold-back keeps a chain and a tail, so a number cannot escape in pieces
`holdOnFinal` holds a text that ends in a digit unit and, while each next text also ends in one,
keeps the chain (at most 4) to redact together. `tail` remembers the last released texts that end
in a digit unit; the next final is redacted with them as context and only its own part leaves. The
design's rule (hold one text, release both even if the second also ends in digits) would release
`12`, `34` and `56` as three separate texts, which no pair check catches but which rebuilds a
six-digit number, and a timer release would let a later final finish a number. The chain and the
tail close both. P32 checks consecutive pairs and was mutation-checked against a version with no
tail; the design's version was reasoned about, not run.
Rejected: the design's single held text.
## D72. `endsInDigitUnit` asks the engine's redaction
It redacts the text with six digits appended and compares with the text redacted alone, so the
digit-word lists stay in the engine (answers open question 1 of live-station). It costs two
redactions per final.
Rejected: a copy of the word lists in the web app.
## D73. A reload restores the stage and the one-shot flags, and never speaks a line it owed
A restored snapshot sets `displayedStage`, the cut-in status and the keen flags. A cut-in that was
still waiting at the reload counts as spoken, and an open keen card reopens silently (the-keen
1.2). So P30 and P33 say "exactly once" only for histories without a reload after the first event.
Stop listening clears the snapshot; a new Start after a reload keeps it until Stop.
Rejected: speaking owed lines after a reload, which would play a cut-in on a later call.
## D74. The station is a plain runtime class behind one hook
`createStationRuntime` holds the pipeline, the scheduler, `stationStep` and the room, with the
browser as injected effects; `useStationRuntime` wires it to React. The privacy property (P36, spy
part) runs the runtime with the real room, the real browser effects and spies, because a hook adds
nothing the property checks. `useStation` stays the listening controller.
Rejected: one large hook, which the 40-line function limit and the tests both resist.
## D75. The pairing QR uses `uqr` 0.1.3
Zero dependencies, MIT, published 3 Apr 2026, about 2 KB of code used. The test reads the drawn
modules back and compares them with the library's own matrix for the pairing URL. No decoder
dependency was added, so the matrix is not decoded to text.
Rejected: `qrcode-generator` (older API, larger) and a local encoder (real work for no gain).
## D76. `/` opens setup until the device has been through it
`keen.setup.done` in `localStorage`, or any stored `keen.station`, means setup is done. Finishing
setup, from `/` or `/setup`, writes the flag. The consent screen follows the browser's language
before the first consent and offers en, hi and ta (D52).
Rejected: a field in `keen.settings`, which other screens build by hand.
## D77. Station E2E fakes the recogniser, not the app
Playwright installs a fake `SpeechRecognition` and no voices before the page loads, so the real
recogniser, echo guard, pipeline, engine and screens run, and `/api` and the room socket are
answered by `page.route` and `page.routeWebSocket`. There is no test hook in the shipped code.
Rejected: `window.__keenTestRecognizer`, which puts test code in the build.
## D78. Static headers in `_headers`, API headers and the error envelope in one middleware
The Worker does not run for static files (`run_worker_first` covers `/api/*` and `/ws/*`), so
`apps/web/public/_headers` carries the CSP and security headers, and `pnpm check-csp` fails CI and
`pnpm deploy` if it drifts or if an inline script has no hash. API answers pass through
`apps/worker/src/policy/middleware.ts`: Origin rule, body limit, needed secrets, then on the way out the
API header set, no CORS headers and the envelope. The envelope step replaces any error body that is not
an `api.error.*` sentence (or one of the three pairing sentences), so a route that forgets is still safe.
Rejected: `run_worker_first: true` (every asset would count against 100,000 Worker requests a day);
`'unsafe-inline'`; trusting each route to build its own error.
## D79. Body limits count a chunked body while it is read
`policy/body-limit.ts` refuses a declared `Content-Length` over the route limit before any handler,
refuses any body on a route that takes none, and wraps other bodies in a counting stream. The design
named Hono's `bodyLimit` helper, which buffers the body first; that would break ai-signal-layer's rule
that a bad token is refused before the body is read (its tests assert `bodyUsed` is false). Browsers send
`Content-Length`, so the eager check covers real traffic. Property P58 therefore says: a declared
oversize is 413 with no D1, provider or Telegram call; a chunked oversize makes the read fail, and may
get 401 first. The 415-before-413 order of `/api/analyze` also holds for undeclared lengths.
Rejected: buffering up to the limit (reads before auth).
## D80. The route policy exempts seven credential-gated routes from rate limits
Requirement 3.2 says only `GET /api/health` has no limit. Seven more routes verify an HMAC credential,
token or secret before any counter, D1 or room call: `GET /api/stations/me`, `DELETE /api/stations/me`,
`DELETE /api/stations/me/guardians/:gid`, `GET /api/guardian/live`, `DELETE /api/guardian/me`,
`GET /ws/sessions/:id` and `POST /api/telegram/webhook`. A flood without a credential costs CPU only,
and a per-address counter on them would add a D1 write to every read and could throttle Telegram's own
servers. Each has a written reason in `policy/routes.ts`, and `test/policy/routes.test.ts` lists them, so
a new exemption needs a deliberate edit. `cache: "public-60"` means the route sets its own public
`Cache-Control` (the Graveyard list uses 300 s). Rejected: new limits on these routes.
## D81. A missing Origin is a non-browser client; logs have a closed schema; boundary reads have reasons
A mutating request with neither `Origin` nor `Sec-Fetch-Site` is judged by its token alone, because the
monitor, the smoke script and Telegram send neither; a cross-site or foreign `Origin` is 403 before the
body is read, and WebSocket upgrades need a matching `Origin`. `log()` accepts only the fields of
`LogEventSchema`; its string fields are patterns that free text does not match. `check-boundaries` is a
heuristic over `apps/*/src`: each unparsed `JSON.parse`, `.json()`, `req.header/param/query`, `getItem`
or event `.data`, and each `console.*` in the Worker, needs a reasoned entry in
`scripts/boundaries-allow.json` (40 today; 16 are console calls waiting for task 3.2 in files other lanes
own). Rejected: requiring `Origin` on every POST; reviewing `console.*` by eye.
## D82. Monitor, deploy chain and audit agent
The monitor creates a demo session like Replay does, so it needs no stored token. It uses 1 of the
20 daily sessions for the runner's address and 3 of the 40 model calls of that session. `pnpm deploy` is
`predeploy`, `pnpm build`, `check-csp`, `wrangler deploy`, then the monitor; `check-dist-pending` joins
the chain when calm-accessibility adds it. The project agent is `keen-security-reviewer` on
`claude-opus-5.5` (D52); it is read-only except `.kiro/reports/`. Before remote migrations the owner
records a D1 Time Travel bookmark; `wrangler d1 export` is rejected because the dump holds Telegram chat
IDs.
## D83. Audit outcomes of 29 Nov 2026
`.kiro/reports/privacy-audit-2026-11-29.md` and `security-review-2026-11-29.md` list no Critical or High
finding. Accepted as they are: station credentials and guardian keys without expiry (S4, revoked by
deleting the row, D25); a station token that outlives its session until expiry (S5, D15); lazy body
counting (S7); the seven rate-limit exemptions (S9); HSTS without `includeSubDomains` (S14); a Telegram
message that keeps a live séance link until the token expires (P2, now stated in `docs/PRIVACY.md`).
Open before the `kiroween-submission` tag: deploy and re-check the live headers (S1); a decision on a
global daily model-call cap (S2); the WebKit CSP run (S3); the invocation-log check (P1); the remaining
Low items are fixes for the owning lanes.
## D84. Demo scripts are purpose-written and live in `packages/corpus/demo/`
Replay plays four calls written for it (digital arrest en, bank KYC hi, courier/customs ta, a benign bank
callback en). Train scripts built the lexicons and prompt examples, so replaying one would show the engine
on text it was built from; dev was used for tuning; the held-out split is forbidden. `pnpm validate-demo`
runs in CI: it fails on a shared id or turn text with `data/all/` (normalised, compared by hash), on any
lexicon or prompt that cites a demo id, and on a lexicon-only replay that misses `demo.expected`. The demo
text was adjusted until the lexicon path reached each stage, which is acceptable only because Replay
publishes no numbers. The Hindi and Tamil drafts are `review: "pending"`. At 1x the default script runs
about 82 s, at 2x about 48 s (`estimateRunS`).
## D85. A tombstone holds keys and numbers, never words
A tombstone is a family, a max stage, a stage trail, one to three explanation keys, a language, a day and a
source. The strict schema has no free-text field, the D1 table has no text, session, station or IP column,
and each viewer reads the keys in their own language. Rejected: a paraphrase stored as text (a free column
could carry caller words). `guessFamily` uses `lexicon/families.json`, built from train only, with Hindi and
Tamil marked pending. The owner approves every tombstone before `/graveyard` shows it, with a bearer token
(`GRAVEYARD_ADMIN_TOKEN`) compared in constant time; Cloudflare Access was rejected as another account setup
for one owner.
## D86. The Graveyard routes join the route policy; the public list sets its own 300 s cache header
The ops-hardening rule is that the task adding a route adds its policy row, so the five Graveyard routes
have rows, and `graveyardPerSession` (1), `graveyardPerClientDay` (5) and `graveyardAdminPerClientHour` (60)
are in `ALL_LIMITS` with one matrix case each. The public list row uses cache `public-60`, which only fills
a missing header, so the handler sets `public, max-age=300` (replay-graveyard 10.1). P56 now allows that one
header on a 200 answer. Open for ops-hardening: an error answer from a `public-60` route would also be
marked public for 60 s, because `applyApiHeaders` ignores the status. The pending-tombstone cleanup
(`cleanupPendingTombstones`) is written and tested but is not yet called from the cron in `src/index.ts`.
## D87. Rehearsal ghosts come from reviewed train scripts, so only English exists today
`scripts/build-ghosts.mjs` reads `data/train/` only and keeps scam scripts with `review: "done"`. Every
Hindi and Tamil train script is still pending, so `ghosts.json` holds eight English ghosts. A Hindi or Tamil
viewer gets the English ghost with a plain note, and a Hindi or Tamil ghost appears as soon as a fluent
speaker marks a train script done and `pnpm build-ghosts` is run. `pnpm check-ghosts` runs in CI and fails
on a stale file or an id outside train. Rehearsal opens no session, calls no model and sends no taar; its
only request is the cached `GET /api/graveyard`.
## D88. `/lab` shows telemetry only, and the E2E suite shares one local Worker
`GET /api/lab` returns provider counts, outcomes, latencies and the degraded share, and nothing from `docs/eval/dev.json`, so `/lab` shows
no evaluation figures; none are bundled or typed in (every published number comes from `docs/claims.json`). The page loads once and on
Refresh and never polls; a hook keeps React's development double mount to one request, so the 60-an-hour limit is not spent twice. Its
palette follows the reader's calm setting (`useSettings`), so it takes the viewer scope when calm-accessibility wires it.
Playwright runs spec files in separate processes, so no file can own `wrangler dev`. `tests/e2e/support/worker.ts` registers each process
as a user in the OS temp folder, one process starts the Worker, and the last user out stops it. E2E never calls a model: the station
page answers `/api/analyze` with a lexicon-only reply (`page.route`), the room and sessions are the real Worker's, and a demo session
stands in for a live one by asking the Worker for `mode: "demo"` and handing the station the fields it reads. Held acknowledgements
(a `routeWebSocket` proxy on the guardian tab) prove that "your family has been alerted" waits for `guardian_notified`.
A full-page reload from Vite's dev server, triggered by another lane saving a file, can reset a station page mid-test; it looks like a
station that stopped listening and shows its restored stage. Rerun when a lane is editing `apps/web/src`.
## D89. Replay opens at 1x, lists only reviewed calls in a demo build, and needs no consent screen
D52 settled that Replay defaults to 1x with 2x available; tasks 4.2 and requirement 3.4 still said 2x, so D52 wins and the E2E taps 2x itself.
`/replay` sits outside the consent gate like `/graveyard`: it opens no microphone and reads no station credential. Judges land on `/`, so the
consent screen and the idle station each carry one small secondary link, "See a replay"; the link is gone during a call. `listScripts()` hides
`review: "pending"` calls in a production build (the Hindi and Tamil demo calls today) and shows all four in development and tests.
## D90. Replay is the station runtime with injected parts, and a Replay final carries the wall clock
`useStationRuntime` gained `recognizer`, `onTrace`, `beforeClear`, `limits` and `callLang`; none changes a live station. A scripted source
stands in for the microphone and emits finals with `at = Date.now()`, not the play clock the design sketched: the hold-back timer compares
`Raw.t` with the runtime's wall clock, so a play-clock time would hold a text for good. Replay finals skip the echo guard by passing an idle
speech activity, since the guard exists for microphones. `privateStore: null` now means the private store is not opened at all, so Replay
touches no secret word or family recording (requirement 4.2). The timeline blocks on the station's own state (speaking, paused, hang-up
prompt, keen card) rather than only on the recogniser's pause, so it holds whatever speaks for the station. `callLang` is the call's language
for the engine, analyze and the tombstone, while the station keeps speaking in the screen language.
## D91. A tombstone is built from a call log kept in the runtime, and the offer lives 10 minutes
The runtime keeps, per call, the verdicts that changed (stage, explanation keys, signal types) and the redacted texts it already sent to the
room, capped at 200 and 300. On reset it hands `{ summary, token, lang }` to `beforeClear` and drops the log; the page keeps only that for 10
minutes. The station token is kept for the same time because the route checks the token's signature and expiry (60 minutes), not room state.
The preview and the request body come from one memoised `TombstoneSubmit`, so they cannot differ. Offered only at max stage 3 or more, after
Stop listening or a Replay end. Not built: sending the tombstone from the séance or from a closed page.
## D92. The Replay and Graveyard E2E run on the real local Worker and read the owner token without printing it
`tests/e2e/support/replay.ts` fakes speech synthesis at a fixed 120 ms a word (so timing is the same on every machine), answers
`/api/analyze` with a lexicon-only reply (no model call), and forwards `/api/sessions` and `/api/graveyard` from a random client address so
the per-client daily limits never block a rerun. The graveyard spec approves through the real route with `GRAVEYARD_ADMIN_TOKEN`, read from
`E2E_GRAVEYARD_ADMIN_TOKEN` or `apps/worker/.dev.vars`, used only as a bearer value and never logged; without it the spec skips with a reason.
It rejects its own tombstone afterwards. Several agents share `test-results/`, so a run that must not be disturbed passes `--output`.

## D93. A hashed inline boot script sets `data-mode` and `lang` before first paint
`apps/web/index.html` holds one classic inline script of 296 bytes (the limit is 600): it reads `keen.viewer` on the séance, Graveyard, `/lab`, Rehearsal and pair routes and `keen.settings` elsewhere, sets `<html data-mode>` and `<html lang>`, and never throws. Its SHA-256 is in the `script-src` of `apps/web/public/_headers`; `check-csp` fails if the two differ, and `check-csp.test.mjs` hashes the script in `index.html` and looks for it in `_headers`. A parent who set calm mode never sees the night palette flash. The route pattern is `VIEWER_PATH` in `settings/scope.ts`, and `boot.test.ts` proves the script and `scopeForPath` agree.
Rejected: a module script (it runs after first paint); an unhashed inline script (the CSP forbids it).
## D94. Two settings scopes, and the viewer scope keeps Sound too
`keen.settings` serves the station, setup and Replay; `keen.viewer` (`{ lang, calm, sound }`, strict) serves the séance, Graveyard, `/lab`, Rehearsal and pair. The judge path opens the demo séance in a second tab of the same browser, so one key would let a séance language change reach the station through the `storage` event. `ScopeProvider` picks the store by path and the viewer store listens for `storage` events on its own key only. Sound is in the viewer schema because the séance menu has the Sound setting and the guardian keen plays on the guardian's device (the design listed only lang and calm). The viewer store returns full `Settings`, so shared screens work unchanged. P51 checks any sequence of choices and reloads against the real boot script. `seance.spec.ts` now seeds `keen.viewer`.
Rejected: one shared key; one key per route (a guardian would choose a language three times).
## D95. Pending strings are stripped at build time, and the dist check reads whole string literals
`apps/web/vite/pending-strip.ts` (build only, off when `VITE_SHOW_PENDING=true`) removes every pending hi and ta value from the locale JSON before bundling, because `import.meta.glob` otherwise ships them. `scripts/check-dist-pending.mjs` runs right after `pnpm build` in CI and in `pnpm deploy`; it prints the key and file, never the value. A value counts only when it appears between quote marks, backticks or tag brackets (also written as `\uXXXX`), and a value equal to the English one is skipped. A plain substring search flagged six pending Tamil and Hindi words that sit inside the engine lexicon's scam phrases, which are not leaks. Mutation checked: a build with `VITE_SHOW_PENDING=true` fails with 815 problems.
Rejected: runtime hiding only (the values still ship).
## D96. Fonts: subset with fonttools through `uv`, 246 KB in total against the 400 KB of D52
The design named the npm package `subset-font`; the brief said no npm dependency, so `scripts/subset-fonts.mjs` runs `uv tool run --from fonttools==4.69.1 --with brotli==1.2.1`. Sources are the official google/fonts repository at commit `5026800714d07231937d92eb4cceabf06e05d74e`, downloaded on demand into the git-ignored `private/fonts-src/`, checked against the SHA-256 in `scripts/lib/fonts.mjs`, and listed in `apps/web/public/fonts/SOURCES.md`. Variable fonts are limited to weights 400 to 700 (Noto also to width 100), hinting is dropped, layout tables are kept. Measured total: 246,460 bytes of WOFF2 (Atkinson Next 18,820; Mono 10,356; IM Fell 40,312; Tiro Devanagari 62,536; Noto Devanagari 70,660; Tiro Tamil 17,096; Noto Tamil 26,680). `check-fonts` enforces 400,000 bytes. A Latin-only page loads only Atkinson (checked in Chromium: `document.fonts` lists no Indic file). `check-fonts` reads each file's character map with a small WOFF2 reader (`scripts/lib/woff2.mjs`, cross-checked once against fontTools) and fails if a locale character has no glyph in the font of its script (P55); joiners and the dotted circle follow the language of their string. Latin fonts are precached and Devanagari and Tamil fonts are cached on first use. IM Fell English SC is used only by `.font-wordmark` on the station wordmark (`checkFellUse`).
Rejected: the Google Fonts CDN (a third-party request and a CSP hole); unsubset files.
## D97. Icons are rasterised with Playwright's Chromium
`apps/web/icons/keen.svg` (a brass jack under one lit amber lamp on bakelite, no text, art inside a circle of radius 176 of 512) is the one source. `scripts/make-icons.mjs` writes `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` (180) and a copy of the SVG into `apps/web/public/icons/`. A test decodes the maskable PNG and checks that every pixel unlike the background lies within 0.4 of the size from the centre. Chrome's installability check on the deployed app is an owner step.
Rejected: `sharp` or `resvg` (a new native or wasm dependency for five files).
## D98. Targets: 56 px on the station and setup, 44 px elsewhere; Tamil sets its largest labels at 24 px
Guardians use the other routes on phones too, so 44 px is kept above WCAG 2.2's 24 px, and 56 px everywhere would make the séance transcript scroll far. A frame of 360 px at calm size (35 px bold) cannot hold the Tamil word "தொடங்குங்கள்" (a screenshot showed it 7 px past the edge and the page 367 px wide), so `:lang(ta)` sets `.station-button` and `.station-large` at 24 px times the scale, and `body` has `overflow-wrap: anywhere` so a long word wraps instead of scrolling the page. `a11y-scripts.spec.ts` checks Hindi and Tamil at 360 px and at 200% text on the Vite dev server (the production build hides unreviewed text) and fails without these rules. The owner checks the wrap points on the Samsung F15 (task 6.2).
Rejected: 24 px targets; 56 px everywhere.
## D99. Calm mode remaps the night colour names, and the keen card and unlit lamps keep their own tokens
`index.css` defines semantic tokens (`--surface`, `--raised`, `--text`, `--muted`, `--accent`, `--danger`, `--safe`, `--focus`, `--lamp-line`) for both modes and, under `[data-mode="day"]`, remaps the raw night names (`bakelite`, `bone`, `cloak`, `lamp`, `brass`, `dress`, `keen`, `focus-night`) to their day pairs. Every screen built with `bg-bakelite text-bone` turns into paper and ink without a calm branch of its own, including the Graveyard, Rehearsal, Replay and `/lab` that had none. The keen card uses `paper`, `ink`, `graphite`, `keen-deep` and `mourning`, which are not remapped, so it looks the same in both modes (an E2E test compares computed styles). Its action is ink on paper (16.56:1), above the 7:1 the card needs. An unlit lamp is drawn with the outline token (`--lamp-line`: brass at night 8.1:1, graphite by day 8.8:1) and its number and label carry the state, because `lamp-off` on bakelite is 1.78:1. P50 checks `TOKEN_PAIRS` against `index.css`, and the sweep reads the colour pairs a route really shows and requires each to be in the table.
Rejected: renaming every class to semantic tokens (a rewrite of other lanes' screens); `keen-fill` for the action (6.06:1).
## D100. The accessibility sweep runs on the built app, and R6.1 is pinned, not met, on three routes
The `a11y-phone`, `a11y-desktop` and `webkit` Playwright projects run `tests/e2e/a11y.spec.ts` against `scripts/e2e-server.mjs`: a build of the web app and `wrangler dev` with the real `_headers`, a random `LINK_HMAC_KEY` as a dev var, and no secret. The station and séance specs stay on the Vite dev server (`chromium`). WebKit drops `upgrade-insecure-requests` from the document response, because it upgrades http://localhost subresources and nothing loads; the rest of the CSP is the production one. `watchCsp` (ops-hardening T1.2) runs on every route in Chromium and, in night mode, in WebKit. P53 as built: a field that changes to a value with nothing to say (alert cleared, degraded off) gives no key, so the property counts changed fields that now have text. R6.1 says one polite live region per route. Every route has exactly one `Announcer`, but the station (`Meter`, `StationScreen`), the séance (`SeanceMeter`, `HangupButton`, `ConnectionNote`) and `/lab` still carry their own `aria-live` or `role="status"` elements, and their own tests assert them. The sweep pins those counts (station 2, séance 2, `/lab` 1) so a new one cannot appear; moving them to the `Announcer` belongs to those lanes (audit finding M1).
Rejected: rewriting other lanes' announcements while they edit those files.
## D101. English shown on a Hindi or Tamil screen is marked `lang="en"` by a net, not only by `T`
Screens draw 223 strings with a plain `t()` and one with `<T>`, so `T` alone cannot meet R8.3 (WCAG 3.1.2) once the demo build hides the unreviewed Hindi and Tamil. The provider records each string that fell back to English, and `useFallbackLangMarks` (a `MutationObserver` in `AppChrome`) sets `lang="en"` on an element made only of such strings, and removes the mark when its text changes. It never overrides a `lang` already set and skips mixed content. The sweep fails on any visible text with two Latin words that has no English `lang` on a hi or ta screen.
Rejected: changing every `t(` call in other lanes' files.
## D102. Eight project agents, updating D10
D10 listed six agents. Two more were added: `keen-security-reviewer` on `claude-opus-5.5` (D52, D82),
read-only except `.kiro/reports/`, and `red-team-scammer` on `claude-haiku-5.5` (keen-mcp), which writes
only its report and candidate scripts. The full set: keen-architect (opus-5.5), keen-builder
(sonnet-5.5), keen-scribe (haiku-5.5), privacy-auditor (opus-5.5), keen-security-reviewer (opus-5.5),
a11y-auditor (sonnet-5.5), release-auditor (haiku-5.5) and red-team-scammer (haiku-5.5).
Rejected: running security review and red-teaming on the builder agent, which would mark its own work.
## D103. A failed room wipe leaves a marker, the room redacts against its own tail, and Settings holds every delete control
Review findings M3 and M4 and the PRIVACY.md gaps, all in one round (spec `bugfix-room-wipe-and-split-numbers`).
- **Wipe marker.** Before `deleteAll()` the room writes `wipe_pending`. While it exists the room is an ended room: connects, messages and RPC answer as an empty room does, and the alarm wipes whatever the clock says, retrying every 60 s. A new `init` wipes first; if that wipe fails too, the new session's save overwrites both keys and clears the marker, so an old retry cannot wipe a live call. The marker is the reducer's input through `StepEnv.wipePending`, so the reducer stays pure.
- **Room redaction.** Each utterance is redacted with `redactWindow` against the last 5 stored lines, and the redacted tail is written back. A séance already watching has the first half (at most 5 digits); the room cannot recall it, and PRIVACY.md says so.
- **Taar label.** A Telegram taar names the verdict's stage while it is 1 or 2. The séance alert keeps stages 3 to 5 until `station/room-sync.ts` stops clamping and `seance-state.ts` widens `Taar.stage`.
- **Settings at `/settings`.** It sits outside the consent gate, because deleting things must always be reachable and nothing listens there. "Remove this station" asks the service first and clears the device only on 200 or 401 (a credential works only while its row exists, so 401 means already gone); it needs a 2 s hold. The séance side has "Unpair this browser" on the waiting screen and in the Menu.
Rejected: clearing the device first (a failed request would leave a station row nobody can reach); auto-redirecting after removal (the confirmation would be lost to a screen reader).
## D105. Hardening round: the Power keeps its name, session IDs are hashed in D1, path IDs are parsed, a removed station ends its room
- **Power name.** `powers/keen/plugin.json` stays `keen-scam-engine`. keen-mcp requirement 9.1, `scripts/test/power.test.mjs`, `docs/KIRO.md` and the install log all name it, and `keen` is already the MCP server name that the workspace registers (D66). The folder is `powers/keen/`; the Power's name is `keen-scam-engine`.
- **Summon hook not in the Power.** The Agent Plugins 1.0.0 manifest has no hooks field. Hooks may only sit in a client-specific folder named by a reverse-domain namespace, and the namespace and file format Kiro reads are not documented there, so nothing was added. `.kiro/hooks/summon-ghost.json` stays the one copy.
- **Rate-limit keys (privacy L4).** `sess-min:` and `calls:` counters carry `sessionKey(sessionId)`: SHA-256 of `rate-sess:` and the ID, 32 hex characters. A session ID is a random 96-bit token, so a plain hash is enough and needs no key in the limits code. Rows written before this change expire by their own windows. Rejected: HMAC with `LINK_HMAC_KEY` like the Graveyard's `sessionSubject`, which would pass the key through `analyzeChecks` for no gain on a random input.
- **Path parameters (security S6).** `:gid`, the tombstone `:id` and the WebSocket `:id` must match `[A-Za-z0-9_-]{12}` or `{16}` (`routes/params.ts`). A bad value is a 400 with the calm envelope that repeats nothing. The check runs after authentication, so an unauthenticated caller still gets 401 and learns nothing about ID formats; on the WebSocket route it runs after the Origin check and before the token check.
- **Removing a station ends its room (privacy L10).** `DELETE /api/stations/me` now calls `SessionRoom.end()`, which runs the same effects as the station's own `end_session`: guardians and the station hear `session_ended`, sockets close, storage and the alarm are deleted. A failed room call is logged without content and does not undo the D1 delete (the same rule as `tell` in `stations/service.ts`).
- **Actions pinned (security S12).** Every `uses:` in `.github/workflows/` is a full commit SHA with the version tag as a comment, and `scripts/test/actions-pinned.test.mjs` fails on any tag-only reference.
Rejected: renaming the Power (it breaks a requirement, a test and the install log for a label); a hooks folder guessed from another client's layout.
## D104. Enamel Exchange replaces Night Exchange
The owner looked at the live app and said it is plain text on a near-black page. The ask: a bright cream background with strong contrast, big type, few words, information shown visually, and art that belongs to this project. `.kiro/steering/ui-design.md` is rewritten as the contract, and `apps/web/src/art/` is the new art kit. (D104 was reserved by that steering file and is appended after D105 because the lanes ran at the same time.)
- **References.** Faxi, Kiroween 2025 Best Resurrection (https://devpost.com/software/faxi-16iecy), used the look of the medium it revived (fax paper, a red seal) and no Halloween props; Keen draws the exchange, the enamel plate and the telegram form instead. GOV.UK colour (https://design-system.service.gov.uk/styles/colour/): flat light page, near-black text, a loud yellow focus state. W3C WAI on older users (https://www.w3.org/WAI/older-users/): less contrast sensitivity, near focus and short-term memory, so big targets and few words. NN/g on seniors (https://www.nngroup.com/articles/usability-for-senior-citizens/): small and light text, startling sounds and hard-to-read errors were the recurring problems. Visual sources: https://en.wikipedia.org/wiki/Telephone_switchboard, https://en.wikipedia.org/wiki/Edmondson_railway_ticket and https://en.wikipedia.org/wiki/Enamel_sign.
- **Palette.** Cream `#FFF8E7` page; white plates with a 3 px ink rim (`#14213D`); `muted #3D3D3D`; exchange blue `#0B3D91` for primary plates and stage 1; signal yellow `#FFC72C` as a lamp fill only, always rimmed in ink; stage colours teal `#00627A`, amber `#8A5A00`, rust `#A8321A`, danger `#B3141E`; safe green `#0A6B4A`; line `#C9B98F` for unlit lamps and dividers. Every text pair is at least 4.5:1 and the keen card keeps 7:1 (P50 reads `index.css`). The focus ring is 3 px exchange blue with a 2 px signal halo.
- **Migration.** Both `data-mode` values are bright. The Night Exchange names (`bakelite`, `bone`, `cloak`, `lamp`, `brass`, `dress`, `keen` and the rest) are remapped to bright tokens in `index.css`, and `LEGACY_ALIAS` in `theme/pairs.ts` plus a test keep the table and the CSS equal, so every screen turned bright at once and later lanes restyle them one by one.
- **Calm mode** is now the same palette with text +25%, Tiro headings, no ambient motion, no ringing, no IM Fell and a plainer switch. It was a second, lighter palette before.
- **Header.** `AppChrome` draws a 64 px header bar with the Keen mark. On the station and the séance the brand is not a link, so a stray tap cannot leave a live call, and it hides from stage 4.
- **Séance escalation.** The steering table is the contract for the atmosphere: stage 1 is the lamp only, grain from stage 2, the scorched edge (vignette, fog) and ringing jacks from stage 3. `seance/core/atmosphere.ts` and seance-view R8.1 changed to match (they had grain at 1 and vignette at 2); Replay's FamilyBoard reads the same mapping.
Rejected: keeping the dark default (the owner's complaint, and a dark page gives the gallery nothing to stand out against); a purely flat icon set without the exchange theme (the lamp, cord and plate do real work as the meter, the guardian's connection and the frame, which is what the Resurrection winner did with its medium).
