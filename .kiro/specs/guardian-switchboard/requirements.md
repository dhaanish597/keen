# Requirements: Guardian switchboard

## Introduction

The switchboard connects one station to its guardians for the length of one call. It creates
sessions, signs links, runs the `SessionRoom` Durable Object that relays redacted utterances,
verdicts and alerts, sends the taar to guardians on the séance page and over Telegram
(@KeenOperatorBot, decision D12), carries **Hang up now** back to the station, and deletes
everything at session end or after 60 minutes. This spec is Requirements-First; correctness
properties are in `design.md`.

The station runs the engine. The pure reducer `step(state, input)` from the scam-engine spec
emits `cut_in`, `taar` and `keen`; the station forwards `taar` and `keen` to the room as alerts.
The room never sees unredacted text and never decides stage or risk.

## Glossary

- **Session**: one room, identified by a 16-character random `sessionId`, live for at most 60
  minutes from creation. Mode `live` or `demo`.
- **Guardian**: a guardian ID (`gid`, 8 characters) with up to two channels: séance sockets and
  one Telegram chat. Alert limits apply per guardian, across channels and reconnects.
- **Alert**: one taar or keen delivered to one guardian on all of its channels, with an `alertId`.
- **Crossing**: an `alert` message from the station (engine event `taar` or `keen`).
- **Confirmed alert**: Telegram `sendMessage` returned HTTP 200 with `ok: true`, or a séance
  socket of that guardian sent `ack` with the alert's `alertId`.
- **Ended**: the station sent `end_session`, or the 60-minute alarm fired.

## Requirements

### Requirement 1: Create a session

**User Story:** As a station, I want to open a session when I start listening, so that family can
be patched in.

#### Acceptance Criteria

1. WHEN `POST /api/sessions` receives a valid `SessionCreateRequestSchema` body (`lang`, `mode`),
   THE Worker SHALL initialise a new `SessionRoom` and answer `{ ok: true, sessionId, expiresAt,
   stationToken, guardianUrl, pairingCode, telegramUrl, demoGuardianUrl }`.
2. THE `expiresAt` SHALL be creation time plus 60 minutes, AND every token and pairing code
   issued for the session SHALL expire no later than `expiresAt`.
3. THE `telegramUrl` SHALL be `https://t.me/KeenOperatorBot?start=<pairingCode>`.
4. WHERE `mode` is `demo`, THE `demoGuardianUrl` SHALL be a séance link for a separate guardian
   of kind `demo`, AND the séance SHALL show the i18n key `seance.demo.label`; WHERE `mode` is
   `live`, `demoGuardianUrl` SHALL be `null`.
5. THE `guardianUrl` and `demoGuardianUrl` SHALL carry the guardian token only in the URL
   fragment (`/seance/<sessionId>#t=<token>`), so that it never reaches a server log.
6. WHEN a client key has created 20 sessions in the current UTC day, THE Worker SHALL answer 429
   with a calm message.
7. IF the body is not JSON or fails the schema, THEN THE Worker SHALL answer 415 or 400 with
   `{ ok: false, error }`.

### Requirement 2: Signed tokens

**User Story:** As a guardian, I want my link to work only for this call, so that nobody can
watch a call later or elsewhere.

#### Acceptance Criteria

1. THE Worker SHALL sign tokens with HMAC-SHA256 using `LINK_HMAC_KEY` over a canonical string of
   version, `sessionId`, role, `gid` and expiry, AND SHALL verify them with `crypto.subtle.verify`.
2. WHEN a token's expiry is not after the current time, THE verifier SHALL reject it.
3. WHEN a session has ended, THE room SHALL reject every token for that session (P18).
4. IF any character of a token is changed, THEN THE verifier SHALL reject it.

### Requirement 3: Connect to the room

**User Story:** As a station or guardian, I want a live socket to the room, so that I see
the call as it happens.

#### Acceptance Criteria

1. WHEN `GET /ws/sessions/:id?role=station|guardian` arrives with `Upgrade: websocket`, a token
   in `Sec-WebSocket-Protocol` (`keen.v1`, `keen.token.<token>`), a token whose session and role
   match, and an allowed `Origin`, THE Worker SHALL forward it to the room, AND THE room SHALL
   accept it with the hibernation API and answer with subprotocol `keen.v1`.
2. THE allowed `Origin` SHALL be the Worker's own origin, or any `http://localhost:<port>` or
   `http://127.0.0.1:<port>` origin when the request host is also localhost or 127.0.0.1.
3. IF the `Origin` is missing or not allowed, the token is invalid, or the session has ended,
   THEN THE Worker SHALL answer 403, 401 or 410 respectively without upgrading, checking in that
   order.
4. WHEN a second station socket connects, THE room SHALL close the older one with code 4001.
5. WHEN a socket connects, THE room SHALL send it a `snapshot`: latest verdict, at most 50 latest
   redacted utterances (guardians only) and guardian presence (station only).

### Requirement 4: Typed messages

**User Story:** As the architect, I want every socket message parsed, so that a broken or
hostile client cannot corrupt the room.

#### Acceptance Criteria

1. THE room SHALL parse every incoming message with `ClientMessageSchema` and accept only the
   types allowed for the sender's role: station `utterance`, `verdict`, `alert`, `ack`,
   `end_session`; guardian `hangup_request`, `ack`.
2. IF a message is larger than 4 KB, fails the schema, or is not allowed for the role, THEN THE
   room SHALL reply `{ type: "error", code }` and drop it, AND after 10 such messages on one
   socket SHALL close it with code 1008.
3. WHEN a socket sends more than 120 messages in one minute, THE room SHALL close it with code 1008.
4. WHEN the room receives an `utterance`, THE room SHALL apply `redact` to its text again before
   storing it or sending it to guardians.
5. THE room SHALL send guardians `utterance`, `verdict`, `alert`, `presence` and
   `session_ended`, and send the station `presence`, `guardian_notified`, `hangup_request`,
   `ack` and `session_ended`, each matching `ServerMessageSchema`.
6. WHEN a guardian socket opens or closes, THE room SHALL send the station `presence` with the
   guardian ID, channel `seance` and state `joined` or `left`.

### Requirement 5: Alert fan-out and the 60-second rule

**User Story:** As a guardian, I want one clear taar, not a flood, so that I act instead of
muting the bot.

#### Acceptance Criteria

1. WHEN the station sends an `alert` (a crossing) and a guardian with at least one channel (an
   open séance socket or a Telegram chat) has had no alert in the last 60 seconds, THE room SHALL
   send that guardian one alert on every channel it has.
2. WHILE a guardian's last alert is less than 60 seconds old, THE room SHALL send that guardian no
   further alert, AND SHALL record the highest stage crossed meanwhile.
3. WHEN 60 seconds have passed since a guardian's last alert and either a higher stage was
   crossed meanwhile or the last alert was not confirmed, THE room SHALL send one more alert with
   the highest stage crossed; THE room SHALL resend an unconfirmed alert at most once per stage.
4. THE room SHALL keep alert timing per guardian in storage, so that reconnects and hibernation do
   not reset it (P17).
5. THE room SHALL send `verdict` and `utterance` messages to guardians without this limit.
6. WHEN a guardian's séance socket connects after a crossing in this session, THE room SHALL treat
   the connect as a crossing at the highest stage crossed so far, for that guardian only.
7. THE room SHALL send each Telegram message with a 2.5 s timeout, AND SHALL send socket messages
   for the same event before starting any Telegram request.

### Requirement 6: Taar content

**User Story:** As a user, I want the taar to carry no words from my call, so that my private
conversation never leaves the room.

#### Acceptance Criteria

1. THE taar SHALL contain only the stage number, the stage's plain label from i18n key
   `stage.<n>.plain`, and the guardian's séance link; it SHALL contain no utterance text,
   evidence, redaction token, station name, phone number or chat ID.
2. THE Telegram text SHALL be rendered from key `taar.telegram.text` in the guardian's language
   (`hi` or `ta` from Telegram `language_code`, else `en`), in Indian telegram style, for example
   `TAAR. KEEN STATION. STAGE 3 TOLD TO KEEP IT SECRET. JOIN NOW STOP`.
3. THE Telegram message SHALL have two inline buttons: "Join the séance" (URL, the guardian's
   séance link) and "Hang up now" (`callback_data`), both labelled from i18n keys.
4. IF a key is missing in the guardian's language, THEN THE room SHALL use the English string.

### Requirement 7: Pair a Telegram chat

**User Story:** As a family member, I want to tap one link and start getting taar in Telegram,
so that I hear about trouble even with the séance page closed.

#### Acceptance Criteria

1. THE pairing code SHALL be at most 64 characters from `[A-Za-z0-9_-]`, HMAC-signed, tied to one
   session, and expire 15 minutes after issue or at `expiresAt`, whichever is earlier.
2. WHEN the webhook receives `/start <code>` with a valid unused code, THE room SHALL add a
   guardian with that chat ID, mark the code used, send the station `presence` with channel
   `telegram` and state `paired`, and THE Worker SHALL reply in telegram style with a "Join the
   séance" button, from key `taar.telegram.paired`.
3. WHEN a code has already been used, THE room SHALL add no guardian and THE Worker SHALL reply
   with key `taar.telegram.used` (P26).
4. WHEN a code is expired, forged or for an ended session, THE Worker SHALL reply with key
   `taar.telegram.expired`.
5. WHEN `POST /api/sessions/:id/pairing-code` carries the station token as a Bearer token, THE
   Worker SHALL return a new code and Telegram link, at most 10 per session.
6. THE room SHALL hold at most 5 guardians, AND WHEN full SHALL reply with `taar.telegram.full`.
7. THE room SHALL store the chat ID only in its own storage, and SHALL NOT store Telegram names
   or usernames.

### Requirement 8: Telegram webhook

**User Story:** As the owner, I want the webhook to accept only Telegram, so that nobody can
fake a pairing or a hang-up.

#### Acceptance Criteria

1. WHEN `POST /api/telegram/webhook` arrives without `X-Telegram-Bot-Api-Secret-Token` equal to
   `TELEGRAM_WEBHOOK_SECRET`, compared in constant time, THE Worker SHALL answer 401 and call no
   room (P25).
2. THE Worker SHALL parse every update with `TelegramUpdateSchema`, AND WHEN an authenticated
   update is invalid or of an unhandled kind, THE Worker SHALL answer 200 and do nothing.
3. WHEN a `callback_query` carries Hang up now data whose session and guardian match the chat
   that pressed it, THE room SHALL send the station `hangup_request`, AND THE Worker SHALL answer
   with `answerCallbackQuery` using key `taar.telegram.hangup_sent`, or
   `taar.telegram.station_offline` when no station socket is open, or `taar.telegram.expired`
   when the session has ended.
4. IF the callback's chat does not match the stored chat for that guardian, THEN THE room SHALL
   send nothing to the station.

### Requirement 9: Hang up now

**User Story:** As a guardian, I want to ask my parent to hang up, so that I can stop the call
before money moves.

#### Acceptance Criteria

1. WHEN a guardian socket sends `hangup_request` or the Telegram button is pressed, THE room SHALL
   send the station one `hangup_request`, at most one per guardian per 10 seconds.
2. WHEN the station sends `ack` for a `hangup_request`, THE room SHALL send that guardian's
   séance sockets `ack` with the same reference.
3. WHEN the station client receives `hangup_request`, it SHALL emit an event for the station UI
   (station spec), AND no switchboard code SHALL end, mute or dial a call.

### Requirement 10: "Your family has been alerted"

**User Story:** As a user, I want the station to say my family was alerted only when it is true,
so that I never rely on help that is not coming.

#### Acceptance Criteria

1. WHEN an alert becomes confirmed for the first time, THE room SHALL send the station
   `guardian_notified` with the `alertId` and `via` (`telegram` or `seance`).
2. THE room SHALL NOT send `guardian_notified` on pairing, on socket connect, on a failed or
   timed-out Telegram send, or for an alert the guardian did not receive.
3. THE station client SHALL treat the session as notified from the first `guardian_notified`
   until the session ends.
4. WHEN the engine emits `cut_in`, THE station SHALL wait at most 3,000 ms for
   `guardian_notified` and then speak `cutin.alerted` only if notified when speech starts,
   otherwise `cutin.listening`; WHEN no guardian has any channel, it SHALL NOT wait.
5. WHEN `guardian_notified` arrives after the cut-in was spoken, THE station SHALL NOT speak
   again and SHALL show the text `station.family.alerted`.

### Requirement 11: Session end and expiry

**User Story:** As a user, I want everything about the call deleted when it ends, so that
nothing is left behind.

#### Acceptance Criteria

1. WHEN the station sends `end_session` or the alarm at `expiresAt` fires, THE room SHALL send
   `session_ended`, close every socket with code 1000, delete its alarm and call
   `storage.deleteAll()`.
2. WHILE a room has no stored session, THE room SHALL reject every connection, pairing, callback
   and RPC call.

### Requirement 12: Demo guardian in a second tab

**User Story:** As a judge, I want to open the guardian view in a second tab, so that I can see
the switchboard work without Telegram.

#### Acceptance Criteria

1. WHEN `demoGuardianUrl` is opened in a second tab of the same browser, THE séance SHALL connect
   as its own guardian, receive verdicts and alerts, and ack alerts so that the station receives
   `guardian_notified` with `via: "seance"`.
2. THE séance and station tabs SHALL share no browser storage keys, so that each tab keeps its
   own role.

### Requirement 13: Webhook registration script

**User Story:** As the owner, I want one command that registers the webhook, so that I never
paste the bot token anywhere.

#### Acceptance Criteria

1. `node scripts/telegram-webhook.mjs` SHALL read `TELEGRAM_BOT_TOKEN` and
   `TELEGRAM_WEBHOOK_SECRET` with `scripts/lib/keychain.mjs`, call `setWebhook` with the
   production webhook URL (or `--url`), `secret_token`, `allowed_updates` `message` and
   `callback_query`, and `drop_pending_updates`.
2. WITH `--check`, THE script SHALL call `getWebhookInfo` and print the URL, pending update count
   and last error message.
3. THE script SHALL print no secret value, no request URL and no error stack; IF a secret is
   missing, THEN it SHALL name the Keychain entry and exit with code 1.

### Requirement 14: Logs and privacy

**User Story:** As a user, I want no trace of my family or my call in logs, so that Keen keeps
its privacy promises.

#### Acceptance Criteria

1. THE Worker and room SHALL NOT log tokens, pairing codes, chat IDs, utterance text, Telegram
   update bodies, bot token or request URLs that contain the bot token.
2. THE switchboard SHALL issue no D1 statement other than the `rate_limits` upsert keyed by
   client key.

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, decision D12 and the brief. Fixed in place:

1. **Token in `?token=` conflicted with safety rule 5 (resolved in 3.1, 1.5).** Workers Logs
   record request URLs, so a query-string token ends up in logs. The WebSocket token now travels
   in `Sec-WebSocket-Protocol` and link tokens in the URL fragment. `role` stays in the query.
2. **"KEEN STATION AMMA" conflicted with safety rule 7 (resolved in 6.1).** Rule 7 allows only the
   stage, its plain label and the séance link, so the taar names no station.
3. **The demo link could make the station lie (resolved in 1.4).** On a live call, a user who
   opened the demo link and acked would trigger "your family has been alerted". Demo links now
   exist only in `demo` sessions.
4. **"Has joined" had no exact meaning (fixed in 5.6, 10.1).** A late séance join now counts as a
   crossing for that guardian. The guardian receives the alert and acks it, and that ack is the
   evidence for `guardian_notified`. Pairing or opening a socket alone never counts.
5. **Unconfirmed resends could repeat every minute (fixed in 5.3)** and are now capped at one per
   stage. Guardians with no channel never consume an alert window (5.1).
6. **Cut-in waited 3 s when nobody could be notified (fixed in 10.4).**
7. **Vague or untestable wording fixed:** "labelled demo" (1.4), the order of the 403/401/410
   checks (3.3), "telegram style" replies now name i18n keys (7.2, 8.3), "the station SHALL
   show" became a client event (9.3), and "write nothing to D1" became a statement-level check
   (14.2). The Telegram timeout moved from Requirement 11 to 5.7.

Checked and left as is, with reasons:

- **How many crossings to expect.** The scam-engine draft emits each event at most once per
  session, so an honest station sends at most two crossings (`taar`, `keen`). The 60-second gate
  still matters for alerts the station resends after reconnecting, for late séance joins (5.6),
  and for a faulty station.
- **Re-redaction in the room (4.4)** uses `redact` per utterance. A digit run split across two
  utterances is caught by the station's `redactWindow`; the room cannot unsend earlier lines.
- **Keen within 60 s of a taar.** The 60-second rule holds for the keen too, so on Telegram a
  stage-5 keen can arrive up to 60 s after a stage-3 taar (trailing alert, 5.3). The séance page
  shows stage 5 at once because verdicts are not limited (5.5).
- **Constant-time comparison (8.1)** cannot be timed reliably in a unit test. The test checks
  that the comparison goes through `constantTimeEqual` (HMAC verify); review confirms the rest.
- **No per-IP limit on WebSocket upgrades or the webhook.** Upgrades need a valid token and are
  limited per socket (4.3). The webhook needs the secret. A per-chat limit would put a chat-ID
  hash in D1, against rule 7.
- **No `/stop` command.** The Worker cannot find a chat's session without storing chat IDs
  outside the room. Pairing ends with the session, at most 60 minutes later.
- **Telegram cannot be tested locally.** URL buttons need https and the webhook points at
  production, so Telegram is checked only on the deployed Worker (task 8.2).
- **Free limits.** Incoming WebSocket messages count toward the 100,000 Durable Object
  requests/day at 20 messages per request, so a long call costs about a hundred requests.

Open questions for the owner:

1. **Pairing per call is a real product gap.** Safety rule 7 keeps chat IDs in the room only, so
   family must pair during each call. In practice that means the elder sharing a link mid-call.
   Should persistent pairing (chat ID held beyond the session, deleted on unpair) be considered
   after the hackathon? It would need rule 7 and the D1 rule changed first.
2. Is moving the token out of `?token=` acceptable? If the query form is required, Workers Logs
   would need URL redaction, and I have not confirmed that it can be configured.
3. With two stations (two parents), a guardian cannot tell which one sent a taar. Should rule 7
   allow a station nickname the user picks?
4. Where do `stage.<n>.plain` and the cut-in keys live? This spec assumes
   `packages/engine/locales/`, shared by web and Worker, and that the station spec owns the strings.
5. The `verdict` message carries `stage`, `risk`, `signals` and `explanationKey`. Does the
   scam-engine `Verdict` type match, or should the room schema import it?
6. P25 to P27 are new catalogue IDs. The redaction-privacy draft already uses P24, so this spec
   starts at P25; please confirm the scam-engine design does not claim P25 to P27.
7. Should `@cloudflare/vitest-pool-workers` be added to test the Durable Object class itself?
   Today it is covered by the fake room and the Playwright test only.
