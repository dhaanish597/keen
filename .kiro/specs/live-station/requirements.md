# Requirements: Live station

## Introduction

The station is the PWA screen on the second device beside the parent's phone on speaker. It sets
itself up once (consent, language, calm mode, nickname, family pairing), listens with the
browser's Web Speech API, redacts on the device, runs the engine locally, asks `/api/analyze` for
model signals, and shows the possession meter, a rite card and a stage border. At stage 3 it cuts
in out loud. "She gets quieter as he gets louder": the higher the stage, the simpler the screen.
The stage-5 card and its audio belong to the-keen; pairing and sessions to guardian-switchboard.
Requirements-First; correctness properties are in `design.md`.

## Glossary

- **Final**: a final recogniser result after dedupe and the self-echo guard.
- **Released utterance**: a final that passed the secret-word mask, redaction and the hold-back,
  and may leave the device. **Window**: the last 6 released utterances.
- **Displayed stage**: the stage the meter shows, from the pure reducer `stationStep` (design).
- **Speaking**: the station is playing a cut-in, prompt or keen line; recognition is paused.
- **Reachable guardian**: a paired Telegram guardian, or a séance guardian with an open socket.
- **Operator line**: a voice line recorded by the owner, bundled as an asset per language.

## Requirements

### Requirement 1: Consent before the first listen

**User Story:** As a parent, I want to know what Keen does with my call before it listens, so that
I agree knowing the facts.

#### Acceptance Criteria

1. WHEN the station app opens with no stored consent of the current version, THE app SHALL show
   the consent screen first and SHALL NOT request the microphone.
2. THE consent screen SHALL state, from i18n keys: speech is processed by the browser's speech
   service; redacted text goes to Groq or Workers AI; no audio is stored; Keen is only for calls
   the user is part of; local law on call monitoring applies; it is not legal advice.
3. WHEN the user taps "I agree", THE app SHALL store the consent version and date in
   `localStorage`, AND SHALL ask again when the version changes.

### Requirement 2: Setup and pairing

**User Story:** As a family member setting up a parent's phone, I want a short setup that pairs
us once, so that family hears about trouble without the parent doing anything during a call.

#### Acceptance Criteria

1. THE setup SHALL ask, one step per screen: language (en, hi, ta), "Who is this station for?"
   (a parent, or me), and a nickname of at most 24 characters.
2. WHEN the answer is "a parent", THE app SHALL turn calm mode on and set Sound to Calm.
3. WHEN the nickname step is done, THE app SHALL call `POST /api/stations` and store the station
   credential under `keen.station`; IF that fails, THEN THE app SHALL say so calmly, keep the
   answers, and offer "Try again" and "Continue without family".
4. THE pairing step SHALL show a QR code of a fresh `pairUrl`, a "Share link" action, an "Open in
   Telegram" link, and the paired guardians by channel and date (no names), each with "Unpair"
   after a confirmation; an expired code SHALL be replaced on request.
5. THE setup SHALL offer the pairing step and the-keen's optional steps (family voice line,
   secret word), each with "Skip for now", and all SHALL be reachable again from Settings.

### Requirement 3: Start and stop listening

**User Story:** As a parent, I want one big button to start, so that I can begin without thinking.

#### Acceptance Criteria

1. WHEN the user taps "Start listening", THE app SHALL, in that tap's handler, create or resume
   the shared `AudioContext`, request a screen wake lock and start the recogniser, AND THEN create
   a live session and open the room socket.
2. IF the session or socket fails, THEN THE app SHALL keep listening locally (Requirement 6).
3. WHEN the microphone is denied, THE app SHALL explain how to allow it and SHALL NOT retry.
4. WHEN the page becomes visible again while listening, THE app SHALL re-acquire the wake lock.
5. WHEN the user taps "Stop listening", THE app SHALL send `end_session`, stop the recogniser,
   release the wake lock, and drop transcript and engine state from memory.

### Requirement 4: Speech recogniser

**User Story:** As the architect, I want the recogniser proven in the Day 1 spike reused, so that
live speech behaves the same on the real screen.

#### Acceptance Criteria

1. THE station SHALL use a recogniser ported from `apps/web/src/spike/`, continuous with interim
   results, in the station language (`en-IN`, `hi-IN`, `ta-IN`).
2. WHEN recognition ends while listening, THE recogniser SHALL restart after 250 ms, or after
   1,500 ms if an error occurred in the last 3 s; WHEN the error is fatal, it SHALL stop and say so.
3. THE recogniser SHALL drop a final whose normalised text equals one of the last 5 finals within 10 s.
4. WHILE speaking, THE recogniser SHALL be paused, AND SHALL resume afterwards without counting a
   restart or emitting a duplicate final.
5. THE recogniser SHALL drop a final captured while speaking, or one with at least 3 words of which
   at least 50% appear in the line just spoken.
6. WHERE Tamil recognition is not marked device-verified in the station config, THE app SHALL
   listen in `en-IN` with a Tamil screen and say so from key `station.speech.ta_pending`.

### Requirement 5: On-device pipeline and model calls

**User Story:** As a parent, I want my call checked on the device first and only redacted text
sent out, so that the model helps without seeing my numbers.

#### Acceptance Criteria

1. WHEN a final arrives, THE app SHALL apply the secret-word mask (the-keen) and run the engine
   `step` at once on the current window plus this final, with no candidates.
2. WHEN a final ends in a digit unit, THE app SHALL hold it back until the next final or 2,000 ms
   (D15), AND SHALL then release the held and next texts redacted together with `redactWindow`, or
   the held text alone with `redact`.
3. THE app SHALL send only released utterances to the room and to `/api/analyze` (P32), AND SHALL
   keep raw text in memory only, at most the last 50 finals, never in any storage.
4. WHEN 1,200 ms pass after the last release, THE app SHALL send the window to `/api/analyze` with
   the station token, with at most one request in flight and at most 40 per session.
5. WHEN a response passes `AnalyzeResponseSchema`, THE app SHALL call `step` with the window that
   was sent and the response signals as candidates.
6. WHEN a response is 429 or 401, THE app SHALL stop analyze calls for 60 s or for the session.

### Requirement 6: Degraded and offline

**User Story:** As a parent, I want to know when Keen is working with less help, so that I stay
careful.

#### Acceptance Criteria

1. WHILE the last analyze answer was lexicon-only, failed or refused, or no session exists, THE
   station SHALL show the badge `station.badge.local`, AND SHALL clear it on an answer with
   `degraded: false`.
2. WHEN the room socket closes, THE app SHALL reconnect with backoff (1, 2, 4, 8, max 15 s) and
   then send the latest verdict and any alert the room has not acknowledged.
3. WHEN the recogniser reports a `network` error, THE station SHALL show `station.offline.speech`
   and keep retrying by Requirement 4.2.
4. THE built app SHALL open offline from the PWA cache with the help footer and an offline note.

### Requirement 7: Meter, rite card and escalation

**User Story:** As a parent, I want a plain sign of how far the call has gone and one line to say,
with a screen that gets simpler as the call gets worse.

#### Acceptance Criteria

1. THE meter SHALL show five lamps and the plain label `stage.<n>.plain` of the displayed stage,
   with no folklore names on the station; each change SHALL update text and a polite live region.
2. THE displayed stage SHALL be the highest verdict stage seen in this session and SHALL never go
   down, including after a reload during the session (P29).
3. WHILE the displayed stage is 1 to 4, THE station SHALL show the rite card `rite.<n>`: one calm
   line the user can say aloud, at most two lines at 28 px, never accusing or provoking.
4. THE border SHALL be 0, 2, 4, 6 or 8 px at displayed stages 0 to 4 (stage 5 is the-keen's).
5. WHEN the displayed stage reaches 4, THE station SHALL hide decorations, the transcript, the
   guardian list and the settings entry, and increase text size by 10%.
6. THE station SHALL show no countdown, flashing, shaking or "!!!"; one element at most SHALL
   animate at a time, for 200 to 400 ms, and none under reduced motion or calm mode.

### Requirement 8: Cut-in and family presence

**User Story:** As a parent, I want the station to speak up on the call, so that the caller hears
I am not alone.

#### Acceptance Criteria

1. WHEN `step` emits `cut_in`, THE station SHALL speak one cut-in line, once per session (P30),
   after waiting at most 3,000 ms for `guardian_notified` when any guardian is reachable.
2. THE station SHALL speak `cutin.alerted` only if `guardian_notified` arrived before speech
   started, otherwise `cutin.listening` (P31); a later `guardian_notified` SHALL only show
   `station.family.alerted` as text.
3. THE station SHALL play the bundled operator line for that key and language, else use
   `speechSynthesis` with a voice for the language, else show the line as text.
4. WHEN a séance guardian joins during the session, THE station SHALL show
   `station.family.joined` and, unless Sound is Off, play the intrusion tone (400 Hz sine, 0.15 s
   on, 4.85 s off, at most 3 repeats) after any current speech.

### Requirement 9: Hang up now request

**User Story:** As a parent, I want to see clearly when my family asks me to hang up, so that I
can act on it.

#### Acceptance Criteria

1. WHEN `hangup_request` arrives, THE station SHALL show `hangup.prompt.title` ("Please hang up
   now.") and `hangup.prompt.body` ("Your family asked."), speak the title once, and send `ack`.
2. THE prompt SHALL be an `alertdialog` that closes only after a 2-second hold on its one action
   and never by itself; WHILE the keen card is open, the request SHALL change the card's first
   line instead (the-keen).
3. THE station SHALL NOT end, mute or dial the call.

### Requirement 10: Strings, sizes, access and help

**User Story:** As a parent who reads Hindi or Tamil, I want every word in my language, easy to
read, with official help in reach.

#### Acceptance Criteria

1. EVERY user-facing string SHALL come from an i18n key in `apps/web/src/locales/` or, if the
   Worker also uses it, `packages/engine/locales/`, AND each locale set SHALL have identical keys
   and placeholders across en, hi and ta (P21).
2. Model-drafted Hindi and Tamil strings SHALL stay marked pending, AND the demo build check SHALL
   fail if a pending string would ship.
3. EVERY station screen SHALL show a footer with `help.1930` (a `tel:1930` link), `help.portal`
   (cybercrime.gov.in) and `help.bank` ("Call your bank on the number printed on your card"),
   kept to one line at stage 4.
4. THE station SHALL use body 22 px, transcript 20 px, button labels 28 px bold, targets ≥ 56 px,
   calm mode +25%, work one-handed at 360 px, and pass axe at stages 0, 3 and 4 in both modes.

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, D12 to D15, guardian-switchboard, the-keen
and the spike code. Fixed in place:

1. **Hold-back delayed the meter (5.1, 5.2).** Only text that leaves the device waits; the local
   `step` runs at once.
2. **Grounding mismatch (5.5).** Candidates name utterance IDs, so `step` gets the window that was
   sent, not the window when the response arrives.
3. **Self-echo guard (4.5).** The spike only flagged echoes. Dropping every final within 1.5 s of
   speech would lose caller lines, so the guard drops finals during speech or with high overlap.
4. **Reload during a call (7.2, 8.1).** Transcripts may not be stored, so a reload loses engine
   state. The displayed stage and fired flags (numbers and booleans only) go to `sessionStorage`.
5. **Hang-up prompt over the keen card (9.2)** would break "one screen, one action".
6. **Offline speech (6.3).** Chrome's recogniser needs the network; the station says it cannot hear
   rather than appear to listen.
7. **Vague wording fixed:** "large" (7.3), "secondary panels" (7.5) and "debounced" (5.4).

Checked and left as is: the lexicon alone can miss calls the model would catch (shown by the
badge); the client's 40-call cap mirrors the Worker's to avoid wasted 429s; utterances while the
socket is down are not replayed to guardians, the latest verdict is.

Open questions for the owner:

1. 5.2 needs the redaction digit-word list. Can the engine lane export `endsInDigitUnit(text)`, so
   the station does not copy the list?
2. Should the listening language be separate from the screen language? This spec uses one (4.6).
3. Will operator lines (8.3) be recorded for en, hi and ta before the demo?
