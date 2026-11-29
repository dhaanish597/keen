<!-- draft: owner review -->
# Architecture

Keen has three parts: a web app that runs on the station and on guardians' phones, one Cloudflare
Worker, and a pure TypeScript engine that both of them import. Everything runs on free plans (the
$0 rule, D4). D-numbers refer to [DECISIONS.md](DECISIONS.md).

## Components

| Component | Where | What it does |
|---|---|---|
| Station | `apps/web/src/station` | Listens, masks, redacts, runs the engine, speaks the cut-in, shows the meter, rite cards and keen card |
| Setup | `apps/web/src/setup` | Consent, language, nickname, pairing, family recording, secret word |
| Séance | `apps/web/src/seance` | The guardian's live view and **Hang up now** |
| Replay, Graveyard, Rehearsal, `/lab` | `apps/web/src/{replay,graveyard,rehearsal,lab}` | Judge path, tombstones, practice, telemetry |
| Engine | `packages/engine` | Redaction, lexicon matcher, grounding, fusion, risk, stages, `step`, prompt builder, shared zod schemas and shared locale strings |
| Worker | `apps/worker` | Hono routes, policy middleware, AI router, session room, D1, Telegram |
| keen-mcp | `packages/mcp` | The engine as stdio MCP tools for Kiro (see [KIRO.md](KIRO.md)) |

The engine has no I/O. Time comes in as `input.now` and there is no randomness, so the same code
runs in the browser, the Worker, keen-mcp and the tests (D48). Thresholds and weights live in
`packages/engine/lexicon/weights.json`, and the warning thresholds cannot be edited there (D46).

## Data flow on a live call

```
STATION (browser, on the device)
  Web Speech API (en-IN, hi-IN; ta-IN only after a device check)
    |  final result, deduplicated; self-echo dropped (D31)
    v
  secret-word mask  -> "[WORD]"                       (D34)
    v
  redaction          -> [NUM] [CARD] [UPI] [EMAIL] [PAN] [IFSC]   (D16-D22)
    v
  engine step        -> stage, risk, verdict, one-shot events (cut-in, taar, keen)
    |                   runs at once, before the hold-back (D29)
    v
  digit hold-back    -> a text that ends in a digit waits for the next one or 2 s (D15, D71)
    |
    +--> debounced POST /api/analyze (about 1.2 s, last 6 utterances, station token)
    |       returns grounded signal candidates -> next engine step confirms them
    |
    +--> WebSocket /ws/sessions/:id: redacted utterances, verdicts, alerts
                                   |
WORKER "keen" (Cloudflare, one origin) |
  policy middleware: Origin rule, body limit, secrets, rate limits, headers, error envelope
  /api/analyze: redact again -> Groq -> Workers AI -> lexicon-only (degraded: true)
                                       |
  SessionRoom (Durable Object, SQLite) <-+
    - redacts each utterance again, keeps the last 50 in storage
    - relays to guardian sockets, one alert per guardian per 60 s
    - sends the Telegram taar; reports guardian_notified back to the station
    - deleteAll() at session end or on the 60-minute alarm
  D1 "keen": stations, guardians, pairing_codes, rate_limits, telemetry, tombstones
  Telegram webhook: /start <code> pairs, /stop unpairs, the Hang up button
  daily cron 03:17 UTC: expired counters, pairing codes and stale pending tombstones
                                   |
GUARDIAN                           v
  séance page (WebSocket)       Telegram @KeenOperatorBot (taar with the séance link)
```

### Station pipeline

The station is three layers (D28). Adapters talk to the browser (speech, Web Audio, wake lock,
storage, fetch, socket). Pure cores decide: the pipeline (mask, hold-back, window), the analyze
scheduler and `stationStep`. Screens render state and run effects. `createStationRuntime` holds the
cores with the browser injected, and Replay reuses it with a scripted source in place of the
microphone (D74, D90).

- Redaction works on the whole window, so a number dictated across a pause is caught (D19).
- The hold-back keeps a chain of digit-ending texts and a tail, so a number cannot leave in pieces
  (D71).
- Fusion is cumulative over the session, so stage and risk do not fall as lines scroll out of the
  window (D43). The stage never goes down and stage 5 is absorbing.
- The displayed stage and the one-shot flags survive a reload in `sessionStorage`. Transcripts and
  engine state are never stored (D30, D73).

### AI router

`/api/analyze` needs a valid station token (D15). The Worker redacts the window again, builds the
prompt with the transcript escaped inside `<transcript>` tags (D20), and tries providers in order:

1. Groq `openai/gpt-oss-20b`, `reasoning_effort: "low"` (D13, D40).
2. Workers AI `@cf/openai/gpt-oss-20b` (D39).
3. Lexicon-only, answered with `degraded: true`.

Each provider gets 2.5 s. A schema failure gets one retry with the zod error appended. A provider
that answered 429 is skipped for a cooldown in that isolate. Whatever a provider returns, the answer
is schema-valid, unknown signal types are dropped, and each candidate must quote the redacted window
(`groundSignals`, D49). The 0.6 confidence bar is applied later, on the station, inside `step`.

Each attempt writes one telemetry row with no content.

### Session room

One `SessionRoom` per station, named `st:<stationId>` for a live call and `demo:<sessionId>` for a
Replay (D23). A second session replaces the first. The route reads the guardians from D1 and hands
them to the room, so the room never queries D1. The room uses the WebSocket hibernation API, and
tokens travel in `Sec-WebSocket-Protocol`, never in the URL (D15).

Messages are zod-typed (`packages/engine/src/switchboard/room-messages.ts`):

| Direction | Types |
|---|---|
| Station to room | `utterance` (redacted text), `verdict`, `alert` (`taar` or `keen`), `hangup_request`, `ack`, `end_session` |
| Room to clients | `snapshot`, `utterance`, `verdict`, `alert`, `presence`, `guardian_notified`, `hangup_request`, `ack`, `session_ended`, `error` |

A verdict on the relay carries stage, risk, the cut-in and keen flags, the explanation keys and the
signal types. Evidence strings stay on the station (D26). The station says "your family has been
alerted" only after `guardian_notified` (P31).

Séance-only guardians whose page is open poll `GET /api/guardian/live` at most every 20 s while
the page is visible, instead of holding a standby socket (D24). A closed page is covered by
Telegram.

### D1 tables

| Table | Columns |
|---|---|
| `stations` | `id`, `nickname`, `lang`, `created_at` |
| `guardians` | `id`, `station_id`, `channel` (`telegram` or `seance`), `chat_id` (Telegram only), `lang`, `created_at` |
| `pairing_codes` | `nonce`, `station_id`, `expires_at`, `used_at` |
| `rate_limits` | `key`, `window_start`, `count`, `expires_at` |
| `telemetry` | `ts`, `route`, `provider`, `model`, `latency_ms`, `ok`, `degraded`, `retry`, `outcome` |
| `tombstones` | `id`, `status`, `family`, `max_stage`, `trail`, `explanation` (keys), `lang`, `day`, `source`, `approved_day` |

No table holds transcript text, a caller number, a caller name or a call time.

### Routes

| Route | Guard |
|---|---|
| `GET /api/health` | none |
| `POST /api/sessions` | rate limit; creates a live or demo session and its tokens |
| `POST /api/analyze` | station token |
| `POST /api/stations` | rate limit; registers a station and returns its credential |
| `GET` and `DELETE /api/stations/me`, `POST /api/stations/me/pairing-codes`, `DELETE /api/stations/me/guardians/:gid` | station credential (D25) |
| `POST /api/pair` | rate limit and a single-use pairing code |
| `GET /api/guardian/live`, `DELETE /api/guardian/me`, `GET /api/seance/status` | guardian key or token |
| `GET /ws/sessions/:id` | session token and matching `Origin` |
| `POST /api/telegram/webhook` | `X-Telegram-Bot-Api-Secret-Token`, compared in constant time |
| `POST /api/graveyard`, `GET /api/graveyard` | station token; public list of approved tombstones |
| `GET /api/graveyard/pending`, `POST /api/graveyard/:id/approve`, `POST /api/graveyard/:id/reject` | owner bearer token (D85) |
| `GET /api/lab` | rate limit; telemetry only (D88) |

Every route has a row in `apps/worker/src/policy/routes.ts` with its auth, body limit, limits and
needed secrets. Static files are served by the assets binding with headers from
`apps/web/public/_headers`. The Worker runs first only for `/api/*` and `/ws/*` (D78).

## Limits

| Limit | Value |
|---|---|
| Analyze, per session | 30 a minute |
| Analyze, per client address | 600 a day |
| Model calls, per session | 40 for the life of the session |
| Model calls, all users together | 900 a UTC day; past that, lexicon-only |
| Sessions, per client address | 20 a day |
| Stations, per client address | 10 a day |
| Pairing codes, per station | 10 a day |
| Pairing attempts, per client address | 20 an hour |
| Séance status, per client address | 30 an hour |
| `/lab`, per client address | 60 an hour |
| Tombstones | 1 per session, 5 a day per client address; owner routes 60 an hour |
| Alerts | 1 per guardian per 60 s, across reconnects |
| Hang up now | 1 send per 10 s per séance tab, with the room's own 10 s backstop (D56) |

Client addresses are counted under an HMAC, never the raw address. The global cap of 900 sits under
Groq's free 1,000 requests a day (D13) and Workers AI's free daily neurons (D39). Seven routes that
check a credential before any counter are exempt from rate limits, each with a written reason (D80).
Over a limit the answer is 429 with a calm sentence, except the 41st model call in a session, which
returns a degraded 200.

## Why these choices

| Choice | Reason | Rejected |
|---|---|---|
| One Worker serves app, API and room (D5) | One deploy, one origin, no CORS | Pages plus a separate Worker |
| Durable Objects on SQLite (D6) | Required on the free plan | |
| Free plans with no card (D4) | Overruns return errors, not bills | AWS services that bill on overrun |
| The model proposes, the rules decide | Caller speech is untrusted; a scammer can say "ignore your instructions" | Letting the model set stage or risk |
| Browser speech, no server transcription (D3) | No audio passes through Keen | Server-side transcription |
| Telegram for a closed séance page (D12) | Delivery without the page open | Web Push only |
| Pair once per station (D14) | The family pairs during setup, not in the middle of a scam | Pairing per call |
| Relay carries signal types, not evidence (D26) | Quotes of the call do not cross the relay twice | Sending the full verdict |
| Polling for séance-only guardians (D24) | Fits the free request budget | Standby sockets, Web Push |
| Tombstones hold keys, not text (D85) | No free-text column can carry caller words | Stored paraphrases |
| Error envelope in middleware (D78) | A route that forgets is still safe | Each route builds its own error |
