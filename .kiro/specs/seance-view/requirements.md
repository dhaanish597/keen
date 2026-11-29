# Requirements: Séance view

## Introduction

The séance is the guardian's live view of a call, in `apps/web`. A guardian reaches it from the
Telegram "Join the séance" button, from a browser paired on `/pair`, or from the demo guardian
link that Replay opens in a second tab. It shows the station's nickname, the possession meter,
the redacted transcript the room relays, risk and explanation lines, the switchboard lamps, the
taar banner and **Hang up now**, which asks the station to ask the user to hang up. "She gets
quieter as he gets louder": the séance gets more haunted as the stage rises, within the motion
limits. The stage-5 card on the séance belongs to the-keen (`SeanceKeen`, `KeenCard`) and is only
hosted here; tokens, rooms, messages and pairing belong to guardian-switchboard.
Requirements-First; correctness properties are in `design.md`.

## Glossary

- **Séance page**: `/seance/<sessionId>#t=<guardianToken>` (one call), or `/seance` (standby).
- **Guardian token, guardian key, demo guardian, snapshot, alert, ack**: as in guardian-switchboard.
- **Received utterance**: an `utterance` message or snapshot entry parsed with `ServerMessageSchema`.
- **Displayed stage**: the highest stage the séance has seen for this session, from a verdict, a
  snapshot or an alert.
- **Atmosphere**: ambient visual layers (grain, vignette, fog) and the jack-lamp ring.
- **Text plate**: the opaque panel holding the transcript, meter text and controls.
- **Jack lamp**: one per guardian in the room. **Seated cord**: shown when that guardian has a
  séance page open.

## Requirements

### Requirement 1: Entry and the token

**User Story:** As a guardian, I want one tap from the taar to the live call, so that I see what
is happening without logging in.

#### Acceptance Criteria

1. WHEN `/seance/<sessionId>` loads with `#t=<token>`, THE séance SHALL read the token, remove the
   fragment with `history.replaceState`, and connect as role `guardian`.
2. THE séance SHALL keep a live token in `sessionStorage` under `keen.seance.<sessionId>` until the
   session ends or the token expires, AND SHALL keep a demo token in memory only (switchboard 16.2).
3. THE séance SHALL never put a token in a query string, a log, a request body or `localStorage`.
4. IF the path or fragment fails its schema, THEN THE séance SHALL show the expired state (9.3)
   and SHALL NOT connect.

### Requirement 2: Standby and "pair this browser"

**User Story:** As a family member who paired this browser, I want the page to join the next call
by itself, so that I need no new link each time.

#### Acceptance Criteria

1. WHEN `/seance` loads with guardian keys in `localStorage` (at most 3 stations), THE séance SHALL
   show standby naming each nickname and poll `GET /api/guardian/live` per key at most every 20 s
   while visible (D24); WHEN one answers `live: true`, it SHALL join that call (two live: choose).
2. WHEN `/seance` loads with no guardian key, THE séance SHALL show `seance.pair.none`: pairing
   needs the link from the station's Family settings, and Telegram alone is enough.
3. WHILE a live séance has no guardian key for its station, THE séance SHALL offer
   `seance.pair.offer` in its menu, never in the main action area.
4. WHEN a poll answers 401, THE séance SHALL delete that key and show `seance.unpaired`.

### Requirement 3: Room data and connection

**User Story:** As a guardian on a weak network, I want the page to show only what the room sent
and recover by itself, so that I neither see invented state nor miss the moment that matters.

#### Acceptance Criteria

1. THE room SHALL add `seance: { nickname, mode, gid, expiresAt }` to snapshots for guardian
   sockets, AND SHALL send `presence` (no chat ID) to guardian sockets as well as the station.
2. `GET /api/seance/status` with `Authorization: Bearer <guardianToken>` SHALL answer
   `{ ok: true, state: "live" | "ended" }`, or 401 for an invalid or expired token, at most 30
   times per client key per hour.
3. THE séance SHALL use the switchboard client (`keen.v1`, token in `Sec-WebSocket-Protocol`),
   reconnect with backoff 1, 2, 4, 8, then every 15 s, and reconnect at once when made visible.
4. WHILE the socket is not open, THE séance SHALL keep the last state on screen and show
   `seance.conn.reconnecting` with the last update time in Atkinson Hyperlegible Mono.
5. WHEN a snapshot arrives, THE séance SHALL merge utterances by `id` and replace risk and
   explanation; WHEN 3 connects fail in a row or 60 s pass without an open socket, it SHALL ask
   the status route.
6. THE séance SHALL parse every message and response with zod and drop anything that fails.

### Requirement 4: Meter, risk and explanation

**User Story:** As a guardian, I want to see how far the script has gone and why, in plain words,
so that I know how worried to be.

#### Acceptance Criteria

1. THE meter SHALL show five stage lamps, the plain label `stage.<n>.plain` first, and the stage
   name `stage.<n>.folklore` (Authority, Accusation, Isolation, Pressure, Extraction) as a smaller
   secondary label; each change SHALL update text and a polite live region once.
2. THE displayed stage SHALL be the maximum stage seen in this session, SHALL never go down, and
   SHALL survive a reload of a live séance through `sessionStorage`, numbers only (P39).
3. THE séance SHALL show `seance.risk` ("Risk {risk} of 100") with a band word (low, raised from the
   cut-in threshold, high from the keen threshold, read from `weights.json`), and the verdict's 1 to
   3 explanation keys translated, never free text, in uncertain wording.

### Requirement 5: Live transcript

**User Story:** As a guardian, I want to read what Keen heard, with numbers hidden, so that I
understand the call without seeing private details.

#### Acceptance Criteria

1. THE transcript SHALL show only received utterances, after applying `redact` again, as text nodes
   (never HTML), ordered by `t` then arrival, with no duplicate `id` (P37).
2. THE transcript SHALL head its lines `seance.transcript.heard` ("Heard on the call") and SHALL
   NOT claim who spoke, because the station cannot tell the caller from the user.
3. THE séance SHALL hold at most 200 lines in memory and write none to any storage.
4. WHILE the displayed stage is 4, THE séance SHALL underline `URGENCY_THREAT` phrases that the
   engine lexicon finds in the redacted lines, for display only.
5. THE transcript SHALL follow new lines unless scrolled up, and then offer `seance.transcript.latest`.

### Requirement 6: Switchboard lamps and the taar banner

**User Story:** As a guardian, I want to see who in the family is on the line and the taar itself,
so that we do not panic separately and I see it even if Telegram is slow.

#### Acceptance Criteria

1. THE switchboard SHALL show one jack lamp per guardian in the room (at most 5), labelled by
   channel, the receiving guardian's marked `seance.jack.you`, each state also shown as text.
2. WHEN a guardian has a séance page open, its jack SHALL be lit with a seated cord, plugged in
   400 ms with one small settle (no motion under reduced motion or calm mode).
3. WHEN an `alert` arrives, THE séance SHALL show the banner `seance.taar.text` (nickname, stage,
   plain label, no utterance text; `seance.taar.risk` with the neutral label and no stage number for a
   stage 0 alert, bugfix-taar-stage-label), announce it once with `role="alert"`, and send `ack` with the
   `alertId` only after the banner is rendered.
4. THE banner SHALL stay until a higher-stage alert replaces it, and SHALL never dismiss itself.

### Requirement 7: Hang up now

**User Story:** As a guardian, I want one button that asks my parent to hang up, so that I can stop
the call before money moves.

#### Acceptance Criteria

1. WHILE the socket is open, THE séance SHALL show **Hang up now** as its one main action, at least
   56 px high, at every stage.
2. WHEN it is pressed, THE séance SHALL send one `hangup_request` and show `seance.hangup.sent`
   ("Sent. Keen is asking her to hang up."), then `seance.hangup.seen` on the station's `ack`, or
   `seance.hangup.unconfirmed` after 10 s without one.
3. THE séance SHALL send at most one `hangup_request` per 10 s across this button, the keen card's
   button and reloads, showing the button disabled with `seance.hangup.wait` meanwhile (P38).
4. WHILE the socket is not open, THE button SHALL be disabled with `seance.hangup.offline`, AND THE
   séance SHALL NOT queue a request or say it was sent.
5. THE séance SHALL never end, mute or dial a call, and SHALL never say the user hung up.

### Requirement 8: Escalation atmosphere

**User Story:** As a guardian, I want the page to grow more urgent as the script advances, without
becoming hard to read.

#### Acceptance Criteria

1. THE atmosphere SHALL follow ui-design (D104): stage 1 lights the lamp only; 2 adds faint grain;
   3 adds the scorched edge (vignette and fog) and rings the jacks of guardians not yet joined;
   4 adds the pressure underline (5.4); 5 hosts
   the-keen's guardian card, whose **Hang up now** goes through the gate of 7.3.
2. Ambient layers SHALL stay outside the text plate, at most 8% opacity, in loops of 20 s or more;
   lamps SHALL breathe at 0.5 Hz or slower; nothing SHALL flash more than 3 times a second (P40).
3. WHERE calm mode is on or `prefers-reduced-motion` is set, THE séance SHALL show no grain, fog,
   vignette or ring, and SHALL keep lamps, cords and the mourning border.
4. THE séance SHALL play no sound except the-keen's guardian keen.

### Requirement 9: Ended, replaced, expired and unpaired

**User Story:** As a guardian, I want to know when a call is over and that its words are gone, so
that I trust what the page says.

#### Acceptance Criteria

1. WHEN `session_ended` arrives with reason `station` or `expired`, THE séance SHALL clear the
   transcript and stored token and show `seance.ended.title` with `seance.ended.deleted`.
2. WHEN the reason is `replaced`, THE séance SHALL say a new call started and, for a paired
   browser, return to standby.
3. WHEN the status route answers 401, THE séance SHALL show `seance.expired` (links work for one
   call and at most 60 minutes; a paired browser joins the next call by itself).
4. WHEN the room closes the socket with 4003, THE séance SHALL show `seance.unpaired`; no ended
   state SHALL reconnect by itself.

### Requirement 10: Strings, layout and access

**User Story:** As a guardian who reads Hindi or Tamil, I want the page in my language and usable
with one hand.

#### Acceptance Criteria

1. EVERY string SHALL come from an i18n key with identical key sets in en, hi and ta (P21); the
   language defaults to the browser's and can be changed in the menu.
2. THE séance SHALL work at 360 px, with targets ≥ 56 px, WCAG 2.2 AA, and axe clean at stages 0,
   3, 4 and 5 in both modes.
3. THE séance SHALL show `seance.privacy` (numbers hidden, deleted at call end), `seance.demo.label`
   in demo mode, and the help footer on every state.

### Requirement 11 (optional, Should): Guardian voice note

**User Story:** As a guardian far away, I want my parent to hear my voice on the call, so that the
caller knows family is there.

#### Acceptance Criteria

1. THIS requirement SHALL NOT ship until the owner amends safety-privacy rule 2, the consent screen
   and PRIVACY.md, and a privacy-auditor review in `.kiro/reports/` approves it.
2. WHERE the station has turned on `settings.voicenote` (off by default), THE séance SHALL offer a
   note of at most 10 s with `seance.voicenote.warning` ("The caller will hear this. Do not say
   names, numbers or places."), play-back, and a separate Send.
3. THE room SHALL relay a note (one binary frame, at most 48 KB) to the open station socket in the
   same handler and never write it to storage, an alarm or a log; with no station socket it SHALL
   drop it and reply `voicenote_undelivered`; at most 1 per guardian per 30 s and 5 per session.
4. THE station SHALL keep a note in memory only, play it once through its speech queue with
   recognition paused, and drop it after playing or after 60 s (P41).

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, D12 to D40, guardian-switchboard,
live-station, the-keen and the committed `room-messages.ts`. Fixed in place:

1. **A browser cannot read a failed upgrade's status** (it sees close 1006), so 3.2 and 3.5 add a
   status route; the expired and ended states are real.
2. **Nickname, mode and own `gid` were in no guardian message.** 3.1 adds them, plus presence.
3. **"Caller and user lines" (5.2).** One microphone hears both sides, so speaker labels would be
   false; lines are "Heard on the call".
4. **The underline needs evidence (5.4)** that the relay drops (D26); a display-only lexicon pass
   on redacted lines supplies it and never changes stage or risk.
5. **Two Hang up now buttons** share one gate (7.3, 8.1); a reload keeps live tokens (1.2); ack
   follows render (6.3), so `guardian_notified` means a page showed the taar.

Checked and left as is: codes come only from the station (switchboard 3.1), so the séance cannot
pair itself; ui-design's ambient drone is cut, since a drone before stage 5 has no job.

**Voice note risk (11).** It conflicts with safety rule 2 ("no audio is sent anywhere Keen
controls"), which targets call audio but covers this relay as written. The caller hears whatever the
guardian says, a token holder can play audio on the parent's speaker, and Cloudflare carries the
bytes. Recognition is paused while a note plays, so its words never reach the transcript or a model.

Open questions for the owner:

1. "Sent. Keen is asking her to hang up." assumes a woman. Use `{nickname}` instead?
2. 3.1 and 3.2 change switchboard files (`room-messages.ts`, `room/core.ts`, a room RPC). Agree
   with the switchboard lane before task 1.2.
3. Is 3 paired stations per browser (2.1) enough?
4. Drop Requirement 11 outright, given the time left?
