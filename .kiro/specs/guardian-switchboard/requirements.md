# Requirements: Guardian switchboard

## Introduction

The switchboard connects a station to the family paired with it. A station registers once at
setup and keeps a signed station credential. Guardians pair with the station once (D14), through
the Telegram bot @KeenOperatorBot or a séance pairing link, and D1 keeps that pairing until
someone unpairs. Each call opens a session from the station. The `SessionRoom` Durable Object
loads the station's guardians, relays redacted utterances, verdicts and alerts, sends the taar to
every paired guardian over Telegram (D12) and to open séance pages, carries **Hang up now** back
to the station, and deletes all session storage at session end or after 60 minutes. This spec is
Requirements-First; correctness properties are in `design.md`.

The station runs the engine. `step(state, input)` (scam-engine) emits `cut_in`, `taar` and
`keen`; the station forwards `taar` and `keen` to the room as alerts. The room never sees
unredacted text and never decides stage or risk.

## Glossary

- **Station**: a D1 row with a random 16-character `stationId`, a nickname (≤ 24 characters,
  chosen by the user, for example "Amma") and a language.
- **Station credential**: an HMAC-signed bearer string bound to one `stationId`, kept in the
  station's `localStorage` and sent only in `Authorization: Bearer`.
- **Guardian**: a D1 row bound to one station, with a random 12-character `gid` and one channel:
  `telegram` (a chat ID) or `seance` (a browser holding a guardian key). Demo guardians exist
  only inside demo rooms and never in D1.
- **Guardian key**: an HMAC-signed bearer string for a `seance` guardian, kept in that guardian's
  browser `localStorage`.
- **Pairing code**: a short-lived, single-use, HMAC-signed code that pairs one guardian.
- **Session**: one call, identified by a 16-character random `sessionId`, live for at most 60
  minutes. Mode `live` (from a station) or `demo` (Replay, no station).
- **Session token**: an HMAC-signed token for one session, role and guardian. It travels only in
  `Sec-WebSocket-Protocol`, `Authorization: Bearer` or a URL fragment, never in a query string.
- **Alert**: one taar or keen delivered to one guardian, with an `alertId`.
- **Crossing**: an `alert` message from the station (engine event `taar` or `keen`).
- **Confirmed alert**: Telegram `sendMessage` returned HTTP 200 with `ok: true`, or a séance
  socket of that guardian sent `ack` with the alert's `alertId`.
- **Ended**: the station sent `end_session`, a newer session replaced it, or the alarm fired.

## Requirements

### Requirement 1: Register a station

**User Story:** As a family setting up a parent's phone, I want the station registered once, so
that family can be paired with it before any call.

#### Acceptance Criteria

1. WHEN `POST /api/stations` receives a valid `StationCreateRequestSchema` body (`nickname`,
   `lang`), THE Worker SHALL insert a `stations` row and answer `{ ok: true, stationId,
   stationCredential, nickname, lang }`.
2. THE nickname SHALL be 1 to 24 code points after NFC and trimming, contain only letters, marks,
   digits, spaces, `.`, `'` and `-`, and be unchanged by `redact`; otherwise THE Worker SHALL
   answer 400 with the calm message from key `api.error.nickname`.
3. WHEN a client key has created 10 stations in the current UTC day, THE Worker SHALL answer 429.
4. `GET /api/stations/me` with a valid station credential SHALL answer the nickname, language and
   the list of guardians as `{ gid, channel, createdAt }`, with no chat ID.
5. IF a station credential fails HMAC verification or its `stations` row does not exist, THEN
   every station route SHALL answer 401.

### Requirement 2: Signing

**User Story:** As a guardian, I want every credential and link to work only for what it was
issued for, so that nobody can watch a call later or elsewhere.

#### Acceptance Criteria

1. THE Worker SHALL sign station credentials, guardian keys, session tokens and pairing codes
   with HMAC-SHA256 using `LINK_HMAC_KEY`, each over a canonical string with its own prefix, AND
   SHALL verify them with `crypto.subtle.verify`.
2. WHEN a session token or pairing code's expiry is not after the current time, THE verifier
   SHALL reject it.
3. IF any character of a credential, key, token or code is changed, THEN THE verifier SHALL
   reject it, AND a MAC issued for one kind SHALL never verify as another kind.
4. WHEN a session has ended, THE room SHALL reject every session token for it (P18).

### Requirement 3: Pairing codes

**User Story:** As a parent, I want to show family one code at setup, so that they pair once and
I never share a link during a scary call.

#### Acceptance Criteria

1. WHEN `POST /api/stations/me/pairing-codes` carries a valid station credential, THE Worker
   SHALL insert a `pairing_codes` row and answer `{ ok: true, code, pairUrl, telegramUrl,
   expiresAt }`, at most 10 codes per station per UTC day.
2. THE code SHALL be at most 64 characters from `[A-Za-z0-9_-]`, bound to one station, and expire
   30 minutes after issue.
3. THE `pairUrl` SHALL be `<origin>/pair#c=<code>` AND THE `telegramUrl` SHALL be
   `https://t.me/KeenOperatorBot?start=<code>`.
4. WHEN a code is redeemed, THE Worker SHALL mark it used and add the guardian in one D1 batch, so
   that a code adds at most one guardian even under concurrent redemption (P26).
5. IF a code is expired, forged, already used, or its station has 5 guardians, THEN THE Worker
   SHALL add no guardian and leave an unused code unused when the only failure is the limit.

### Requirement 4: Pair through Telegram

**User Story:** As a family member, I want to tap one link and get taar in Telegram, so that I
hear about trouble even with the séance page closed.

#### Acceptance Criteria

1. WHEN the webhook receives `/start <code>` with a valid unused code, THE Worker SHALL add a
   `telegram` guardian with that chat ID and the language from Telegram `language_code` (`hi`,
   `ta`, else `en`), AND SHALL reply with key `taar.telegram.paired`, which names the nickname.
2. WHEN the chat is already paired with that station, THE Worker SHALL add no row, leave the code
   unused, and reply with `taar.telegram.paired`.
3. THE Worker SHALL reply `taar.telegram.used`, `taar.telegram.expired` or `taar.telegram.full`
   for a used, expired or forged, or full code respectively.
4. THE Worker SHALL store no Telegram name, username or message text.

### Requirement 5: Pair a séance browser

**User Story:** As a family member without Telegram, I want to pair this browser, so that an open
séance page joins the next call.

#### Acceptance Criteria

1. WHEN `/pair` loads with `#c=<code>`, THE page SHALL offer two actions, "Get taar on Telegram"
   (opens `telegramUrl`) and "Use this browser", from i18n keys, and SHALL NOT send the code
   until one is chosen.
2. WHEN `POST /api/pair` receives a valid unused code and a `lang`, THE Worker SHALL add a
   `seance` guardian and answer `{ ok: true, gid, guardianKey, nickname }`, AND THE page SHALL
   store the key under `keen.guardian.<stationId>` and remove the fragment from the address bar.
3. WHILE a séance page with a guardian key is visible, THE page SHALL call
   `GET /api/guardian/live` at most every 20 s, AND WHEN the station has a live session, THE
   Worker SHALL answer `{ live: true, sessionId, guardianToken, expiresAt }`, otherwise
   `{ live: false }`.
4. WHEN a client key has redeemed 20 codes through `/api/pair` in the current UTC hour, THE Worker
   SHALL answer 429.

### Requirement 6: Unpair

**User Story:** As a guardian or a parent, I want to undo a pairing at any time, so that nobody
keeps getting alerts about my calls.

#### Acceptance Criteria

1. THE Worker SHALL delete a guardian row WHEN the station calls
   `DELETE /api/stations/me/guardians/:gid`, WHEN the séance guardian calls
   `DELETE /api/guardian/me`, or WHEN a chat sends `/stop` (all rows for that chat).
2. WHEN the station calls `DELETE /api/stations/me`, THE Worker SHALL delete the station, its
   guardians and its pairing codes in one batch.
3. WHEN a guardian is deleted while its station has a live session, THE room SHALL drop that
   guardian, close its séance sockets with code 4003 and send the station `presence` with state
   `unpaired`.
4. AFTER a guardian row is deleted, THE switchboard SHALL send that guardian no alert, no
   Telegram message other than the unpair reply, and no session token (P28).
5. WHEN the station unpairs a Telegram guardian, THE Worker SHALL send that chat key
   `taar.telegram.unpaired`, which names only the nickname.

### Requirement 7: Create a session

**User Story:** As a station, I want a session when I start listening, so that my paired family
is patched in.

#### Acceptance Criteria

1. WHEN `POST /api/sessions` with mode `live` carries a valid station credential, THE Worker SHALL
   load the station's guardians from D1, initialise the station's room with them, and answer
   `{ ok: true, mode: "live", sessionId, expiresAt, stationToken, guardians }`.
2. WHEN the station's room already holds a live session, THE room SHALL end it with reason
   `replaced` (Requirement 15) before starting the new one.
3. WHEN `POST /api/sessions` with mode `demo` arrives, THE Worker SHALL initialise a separate demo
   room with no D1 guardians and answer `{ ok: true, mode: "demo", sessionId, expiresAt,
   stationToken, demoGuardianUrl }`; IF mode `live` arrives without a valid credential, THEN 401.
4. THE `expiresAt` SHALL be creation time plus 60 minutes, AND every session token SHALL expire no
   later than `expiresAt`.
5. WHEN a client key has created 20 sessions in the current UTC day, THE Worker SHALL answer 429.
6. IF the body is not JSON or fails the schema, THEN THE Worker SHALL answer 415 or 400.

### Requirement 8: Connect to the room

**User Story:** As a station or guardian, I want a live socket to the room, so that I see the
call as it happens.

#### Acceptance Criteria

1. WHEN `GET /ws/sessions/:id?role=station|guardian` arrives with `Upgrade: websocket`, a token in
   `Sec-WebSocket-Protocol` (`keen.v1`, `keen.token.<token>`) whose session and role match, and an
   allowed `Origin`, THE Worker SHALL forward it to the room named by the token, AND THE room
   SHALL accept it with the hibernation API and answer with subprotocol `keen.v1`.
2. THE allowed `Origin` SHALL be the Worker's own origin, or a `localhost` or `127.0.0.1` origin
   when the request host is also local.
3. IF the `Origin` is missing or not allowed, the token is invalid, or the session has ended, THEN
   THE Worker SHALL answer 403, 401 or 410 respectively without upgrading, in that order.
4. WHEN a second station socket connects, THE room SHALL close the older one with code 4001.
5. WHEN a socket connects, THE room SHALL send it a `snapshot`: latest verdict, at most 50 latest
   redacted utterances (guardians only), and guardians with their reachable channels (station).

### Requirement 9: Typed messages

**User Story:** As the architect, I want every socket message parsed, so that a broken or hostile
client cannot corrupt the room.

#### Acceptance Criteria

1. THE room SHALL parse every incoming message with `ClientMessageSchema` and accept only the
   types allowed for the sender's role: station `utterance`, `verdict`, `alert`, `ack`,
   `end_session`; guardian `hangup_request`, `ack`.
2. THE `verdict` message SHALL carry `RoomVerdictSchema`, derived from the engine `VerdictSchema`
   (stage, risk, cutIn, keen, explanation keys) plus the list of signal types, and no evidence.
3. IF a message is larger than 4 KB, fails the schema, or is not allowed for the role, THEN THE
   room SHALL reply `{ type: "error", code }` and drop it, AND after 10 such messages or more than
   120 messages in one minute on one socket SHALL close it with code 1008.
4. WHEN the room receives an `utterance`, THE room SHALL apply `redact` to its text again before
   storing it or sending it to guardians.
5. THE room SHALL send only messages matching `ServerMessageSchema`, AND WHEN a guardian socket
   opens or closes or a guardian is added or removed, SHALL send the station `presence`.

### Requirement 10: Alert fan-out and the 60-second rule

**User Story:** As a guardian, I want one clear taar, not a flood, so that I act instead of
muting the bot.

#### Acceptance Criteria

1. WHEN a crossing arrives and a guardian with a reachable channel (a Telegram chat or an open
   séance socket) has had no alert in the last 60 s of this session, THE room SHALL send that
   guardian one alert on every reachable channel.
2. WHILE a guardian's last alert is less than 60 s old, THE room SHALL send it no further alert
   and SHALL record the highest stage crossed meanwhile.
3. WHEN 60 s have passed since a guardian's last alert and a higher stage was crossed meanwhile or
   the last alert was not confirmed, THE room SHALL send one more alert with the highest stage
   crossed, resending an unconfirmed alert at most once per stage.
4. THE room SHALL keep alert timing per guardian in storage, so that reconnects and hibernation do
   not reset it (P17).
5. WHEN a guardian's séance socket connects, or a guardian pairs, after a crossing in this
   session, THE room SHALL treat it as a crossing at the highest stage so far, for that guardian.
6. THE room SHALL send socket messages for an event before starting any Telegram request, and each
   Telegram request SHALL have a 2.5 s timeout. `verdict` and `utterance` have no rate limit.

### Requirement 11: Taar content

**User Story:** As a user, I want the taar to carry no words from my call, so that my private
conversation never leaves the room.

#### Acceptance Criteria

1. THE taar SHALL contain only the station nickname, the stage number, the stage's plain label
   (`stage.<n>.plain`) and that guardian's séance link. The stage is the verdict's real stage when the
   taar fired (1 to 5); a taar raised by risk alone before any stage (stage 0) carries the neutral label
   `taar.label.risk` and no stage number (bugfix-taar-stage-label); it SHALL contain no utterance text,
   evidence, redaction token, phone number or chat ID (P27).
2. THE Telegram text SHALL be rendered from `taar.telegram.text` (stages 1 to 4), `taar.telegram.risk`
   (stage 0) or `taar.telegram.keen` (stage 5) in the guardian's language, as plain text with no `parse_mode`,
   for example `TAAR. AMMA. STAGE 3 TOLD TO KEEP IT SECRET. JOIN NOW STOP`.
3. THE Telegram message SHALL have two inline buttons, "Join the séance" (URL) and "Hang up now"
   (`callback_data`), labelled from i18n keys; missing keys SHALL fall back to English.
4. THE séance link SHALL be `<origin>/seance/<sessionId>#t=<guardianToken>`.

### Requirement 12: Telegram webhook

**User Story:** As the owner, I want the webhook to accept only Telegram, so that nobody can fake
a pairing or a hang-up.

#### Acceptance Criteria

1. WHEN `POST /api/telegram/webhook` arrives without `X-Telegram-Bot-Api-Secret-Token` equal to
   `TELEGRAM_WEBHOOK_SECRET`, compared in constant time, THE Worker SHALL answer 401 and touch
   neither D1 nor any room (P25).
2. THE Worker SHALL parse every update with `TelegramUpdateSchema`, AND WHEN an authenticated
   update is invalid or of an unhandled kind, SHALL answer 200 and do nothing.
3. WHEN a `callback_query` carries Hang up now data whose guardian row exists with the pressing
   chat's ID, THE room SHALL send the station `hangup_request`, AND THE Worker SHALL answer with
   `taar.telegram.hangup_sent`, `taar.telegram.station_offline` or `taar.telegram.expired`.
4. IF the guardian row is missing or its chat ID differs, THEN THE room SHALL send nothing.

### Requirement 13: Hang up now

**User Story:** As a guardian, I want to ask my parent to hang up, so that I can stop the call
before money moves.

#### Acceptance Criteria

1. WHEN a guardian socket sends `hangup_request` or the Telegram button is pressed, THE room SHALL
   send the station one `hangup_request`, at most one per guardian per 10 s.
2. WHEN the station sends `ack` for a `hangup_request`, THE room SHALL send that guardian's séance
   sockets `ack` with the same reference.
3. No switchboard code SHALL end, mute or dial a call; the station shows a prompt (live-station).

### Requirement 14: "Your family has been alerted"

**User Story:** As a user, I want the station to say my family was alerted only when it is true,
so that I never rely on help that is not coming.

#### Acceptance Criteria

1. WHEN an alert becomes confirmed for the first time, THE room SHALL send the station
   `guardian_notified` with the `alertId` and `via` (`telegram` or `seance`).
2. THE room SHALL NOT send `guardian_notified` on pairing, on socket connect, on a failed or
   timed-out Telegram send, or for an alert the guardian did not receive.
3. THE station client SHALL treat the session as notified from the first `guardian_notified`
   until the session ends, AND SHALL choose the cut-in line by `chooseCutInLine` (design).

### Requirement 15: Session end and expiry

**User Story:** As a user, I want everything about the call deleted when it ends, so that nothing
is left behind.

#### Acceptance Criteria

1. WHEN the station sends `end_session`, a newer session replaces this one, or the alarm at
   `expiresAt` fires, THE room SHALL send `session_ended` with reason `station`, `replaced` or
   `expired`, close every socket with code 1000, delete its alarm and call `storage.deleteAll()`.
2. WHILE a room holds no session, THE room SHALL reject every connection, callback and RPC call
   except `init`, `addGuardian`, `removeGuardian` and `liveFor`, which answer without effect.

### Requirement 16: Demo guardian in a second tab

**User Story:** As a judge, I want to open the guardian view in a second tab, so that I can see
the switchboard work without Telegram.

#### Acceptance Criteria

1. WHEN `demoGuardianUrl` is opened in a second tab, THE séance SHALL connect as a demo guardian,
   receive verdicts and alerts, and ack alerts so that the station gets `guardian_notified` with
   `via: "seance"`.
2. Demo links SHALL exist only in demo sessions, AND the demo séance SHALL keep its token in memory
   only and show `seance.demo.label`.

### Requirement 17: Webhook registration script

**User Story:** As the owner, I want one command that registers the webhook, so that I never paste
the bot token anywhere.

#### Acceptance Criteria

1. `node scripts/telegram-webhook.mjs` SHALL read `TELEGRAM_BOT_TOKEN` and
   `TELEGRAM_WEBHOOK_SECRET` with `scripts/lib/keychain.mjs` and call `setWebhook` with the
   production URL (or `--url`), `secret_token`, `allowed_updates` `message` and `callback_query`,
   and `drop_pending_updates`; WITH `--check` it SHALL print `getWebhookInfo` fields.
2. THE script SHALL print no secret value and no request URL; IF a secret is missing, THEN it
   SHALL name the Keychain entry and exit with code 1.

### Requirement 18: Storage, logs and privacy

**User Story:** As a user, I want no trace of my calls in the database or logs, so that Keen keeps
its privacy promises.

#### Acceptance Criteria

1. THE migration `apps/worker/migrations/0003_stations.sql` SHALL create `stations`, `guardians`
   and `pairing_codes` with exactly the columns in `design.md`, AND D1 SHALL hold no transcript
   text, caller number, caller name, session ID or call time.
2. THE switchboard SHALL issue D1 statements only against `stations`, `guardians`,
   `pairing_codes` and `rate_limits`.
3. THE Worker and room SHALL NOT log credentials, keys, tokens, pairing codes, chat IDs,
   nicknames, utterance text, Telegram update bodies or the bot token.
4. THE daily cron SHALL delete pairing codes whose expiry has passed.

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, decisions D12 to D15 and the brief. The first
draft's fixes still apply: tokens never in query strings (8.1, 11.4), the cut-in never claims an
alert that was not confirmed (14.2), unconfirmed resends capped per stage (10.3), the check order
of 403, 401 and 410 (8.3), and the webhook's constant-time check (12.1).

Reconciled 29 Nov with D14/D15:

1. **Per-call pairing replaced by per-station pairing (D14).** New Requirements 1, 3, 4, 5 and 6;
   Requirement 7 now loads guardians from D1. The per-session `guardianUrl` and per-session
   pairing codes are gone; a live séance is reachable only by paired guardians.
2. **Nickname in the taar (11.1).** Safety rule 7 now allows it. The nickname is validated against
   `redact` (1.2) so it can never carry a number, and Telegram text uses no `parse_mode`.
3. **One room per station.** The room is named by `stationId`, so a guardian's live lookup (5.3)
   and the Telegram callback (12.3) find the call without D1 storing session IDs or call times
   (18.1). A second session replaces the first (7.2).
4. **Unpaired guardians (6.3, 6.4, P28).** Unpairing during a call removes the guardian from the
   room at once, not at session end.
5. **Pairing-code races (3.4, 3.5).** Redemption is one D1 batch; a full station does not burn the
   code.
6. **Verdict type (9.2).** `RoomVerdictSchema` picks the engine `VerdictSchema` fields and replaces
   `signals` with signal types, so evidence never crosses the relay twice and messages stay
   under 4 KB.
7. **Migration number (18.1).** ai-signal-layer already owns `0001_telemetry.sql` and
   `0002_rate_limits.sql`, so this spec uses `0003_stations.sql`, not `0002`.
8. **`/api/analyze` auth (D15)** uses this spec's `verifyToken`; ai-signal-layer task 4.6 waits for
   task 2.2 here.

Checked and left as is:

- **Alert timing resets between calls (10.4).** `deleteAll` at session end clears it, so a new call
  within 60 s can alert again. That is a new call, so the alert is right.
- **Keen up to 60 s late on Telegram.** The 60-second rule covers the keen. The séance shows stage 5
  at once because verdicts are not limited.
- **Polling cost (5.3).** One visible séance page polls 4,320 times a day at most, against 100,000
  Worker requests a day. Polling stops while the page is hidden.
- **Station credential has no expiry.** It is revocable by deleting the station (6.2); a lost
  device means re-running setup and re-pairing.
- **Telegram cannot be tested locally**: URL buttons need https; task 8.2 checks it on production.

Open questions for the owner:

1. Pairing codes expire after 30 minutes (3.2). Is that long enough when the code goes to family in
   another city over WhatsApp?
2. A station whose device is wiped leaves its guardian rows in D1 until a guardian sends `/stop`
   or unpairs. An idle cleanup would need a "last used" date, which 18.1 forbids. Accept this?
3. Séance-only guardians get nothing with the page closed (5.3). Is Telegram-first in the setup
   copy enough, or should the station warn when no guardian has Telegram?
