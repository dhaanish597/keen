# Requirements: The keen

## Introduction

The keen is the stage-5 alert. On the station it is calm: a black-bordered mourning card with
three lines and one action, a low cue, then the family's own recorded voice, the secret-word rite
and the "come tomorrow" ward. On guardian screens it is the full keen: a synthesized wail, the same
mourning card with **Hang up now**, and a stage-5 taar over Telegram. Family voice lines and the
secret word stay on the station device. This spec is Requirements-First; correctness properties
are in `design.md`. It uses `stationStep` (live-station), the switchboard client and `renderTaar`
(guardian-switchboard).

## Glossary

- **Keen trigger**: the engine event `keen` (stage 5 or risk ≥ 70) on the station, or a verdict
  with `keen: true` or an alert at stage 5 on a séance.
- **Mourning card**: the stage-5 `alertdialog`: paper background, 16 px black border, at most three
  lines, one action.
- **Hold**: a continuous press of the card's action by pointer, touch, Enter or Space. A hold is
  complete after 2,000 ms without release, cancel, pointer leave or blur.
- **Family voice line**: a clip recorded in the browser during setup, line ID `family.keen`.
- **Secret word**: an optional word the family agrees on, entered at setup on the station.
- **Sound setting**: Calm, Full or Off, stored per device.

## Requirements

### Requirement 1: When the keen fires

**User Story:** As a parent, I want the strongest warning once, at the right moment, so that it
means something when it comes.

#### Acceptance Criteria

1. WHEN the station receives the first keen trigger of a session, THE station SHALL open the
   mourning card and start the keen sequence (P33).
2. THE station SHALL start the keen sequence at most once per session, including after reconnects,
   repeated triggers and page reloads; a reload SHALL reopen the card without sound if the card was
   not yet closed.
3. WHEN a séance receives its first keen trigger of a session, THE séance SHALL open its mourning
   card and play the guardian keen once (P33).

### Requirement 2: Station mourning card

**User Story:** As a frightened parent, I want one plain card that I cannot lose by accident, so
that I know what to do.

#### Acceptance Criteria

1. THE card SHALL have a paper background, a 16 px black border, a 44 px headline and three lines:
   `keen.card.headline` ("This sounds like a scam."), the rite line, and `keen.card.ward` ("Real
   officials will let you call back tomorrow.").
2. THE rite line SHALL be `keen.card.rite.secret` ("Ask the caller for our family's secret word.")
   WHERE the family set up a secret word, otherwise `keen.card.rite.callback` ("Hang up and call
   your family on their usual number.").
3. THE card SHALL be an `alertdialog` labelled by the headline and described by the other lines,
   with focus moved to its one action (≥ 64 px high), and contrast of at least 7:1.
4. THE card SHALL look the same in calm and night modes, use no IM Fell type, and enter with a
   300 ms cross-fade (none under reduced motion) with no zoom, shake or scale.
5. WHILE the card is open, THE station SHALL hide every other panel except the help footer.
6. WHEN `hangup_request` arrives while the card is open, THE station SHALL replace the headline with
   `hangup.prompt.title`, speak it once after the current line, and send `ack`.

### Requirement 3: Hold to close, never by itself

**User Story:** As a parent, I want the warning to stay until I choose to close it, so that a slip
of the hand or a timer never hides it.

#### Acceptance Criteria

1. THE card SHALL close only when a hold on its action completes (P34).
2. WHEN a hold is released, cancelled, or loses focus or pointer before 2,000 ms, THE card SHALL
   stay open and reset the hold.
3. WHILE a hold is in progress, THE action SHALL show progress as text and a fill (not colour
   alone), and announce `keen.card.hold_hint` ("Keep holding") once.
4. THE card SHALL NOT close on Escape, a tap outside, a timer, a new verdict or a session end.
5. WHEN the card closes, THE station SHALL keep the stage-5 border and plain label, and record the
   close so that a reload does not reopen the card.

### Requirement 4: Station keen sequence

**User Story:** As a parent, I want my family's voice on the call, so that the caller hears I am
not alone and I hear someone I trust.

#### Acceptance Criteria

1. THE sequence SHALL pause recognition, then play in order: the low cue (unless Sound is Off), the
   family voice line, the spoken rite line, the spoken ward line; then resume recognition.
2. WHERE no family voice line is stored, THE sequence SHALL speak `keen.voice.fallback` ("This is
   Keen, the operator. Your family would want you to hang up and call them.") instead.
3. Spoken lines SHALL use the bundled operator line, else `speechSynthesis`, else no sound (the
   card text stays), AND THE sequence SHALL last at most 30 s.
4. THE station SHALL never speak the secret word, never claim the family was alerted unless
   `guardian_notified` arrived, and never imitate a relative, the police or a bank in synthesized
   speech.
5. WHERE the device supports vibration and Sound is not Off, THE station SHALL vibrate once for at
   most 400 ms at the trigger.

### Requirement 5: Family voice line

**User Story:** As a family member, I want to record a short message on the station once, so that
my parent hears my real voice during a scam.

#### Acceptance Criteria

1. WHERE `MediaRecorder` is available, THE setup SHALL offer to record `family.keen` with a
   suggested script, at most 15 s, with play, re-record and delete.
2. THE suggested script SHALL say only what is always true ("It's me. Please hang up now and call
   me back."), and SHALL NOT say the family knows about this call.
3. THE recording SHALL be stored only in the station's IndexedDB, never in `localStorage`, never in
   a network request or socket message, and never in logs (P36).
4. IF the microphone is denied, recording fails or storage is full, THEN THE setup SHALL say so
   calmly and continue without the line.
5. THE app SHALL call `navigator.storage.persist()` after the first recording and show the result.

### Requirement 6: Secret word

**User Story:** As a family, I want a word only we know, so that my parent can test a caller who
claims to be one of us.

#### Acceptance Criteria

1. THE setup SHALL ask whether the family has a secret word and, optionally, let them type it
   (1 to 32 characters) on the station.
2. THE word SHALL be stored only in the station's IndexedDB and never sent, logged, spoken or
   shown on the station view (P36).
3. WHEN a word is stored, THE station SHALL replace every whole-word, case-insensitive occurrence
   of it in a final with `[WORD]` before any other processing (live-station 5.1).
4. Settings SHALL show the word only during a 2-second hold, and SHALL let the family delete it.

### Requirement 7: Guardian keen

**User Story:** As a guardian, I want an alert I cannot miss but that does not panic me, so that I
act at once.

#### Acceptance Criteria

1. WHEN a séance opens its mourning card, it SHALL show three lines: `keen.guardian.headline`
   ("{nickname}'s call sounds like a scam."), `stage.5.plain`, and the folklore label
   `keen.guardian.folklore` ("The keen") as a secondary label, with one action **Hang up now**.
2. WHEN **Hang up now** is pressed, THE séance SHALL send `hangup_request` and show
   `seance.hangup.sent`, then `seance.hangup.seen` when the station's `ack` arrives.
3. THE séance card SHALL follow Requirements 2.3, 2.4 and 3 (hold to close, never by itself).
4. THE guardian keen sound SHALL be synthesized with Web Audio and SHALL use no recording.
5. WHEN the séance has no unlocked `AudioContext`, it SHALL show `seance.sound.locked` ("Tap to turn
   on sound") and play the keen on the next tap if the card is still open.
6. THE stage-5 Telegram taar SHALL be rendered by `renderTaar` with `taar.telegram.keen` and SHALL
   follow guardian-switchboard Requirements 10 and 11.

### Requirement 8: Sound levels and settings

**User Story:** As anyone hearing Keen, I want sounds that are clear but never harsh, so that they
help instead of frightening.

#### Acceptance Criteria

1. EVERY sound SHALL be synthesized from envelope specs checked by pure functions, run through one
   master gain and compressor, with every attack ≥ 10 ms.
2. Station cues SHALL peak at ≤ −12 dBFS; the guardian keen SHALL peak at ≤ −10 dBFS and its first
   attack SHALL be ≥ 0.8 s (P35).
3. THE guardian keen SHALL have at most 3 phrases within 12 s, each with a pitch that never rises,
   so that it cannot sound like a siren; nothing SHALL repeat faster than 3 times a second.
4. Sound SHALL default to Calm on a station set up for a parent and Full elsewhere; Calm plays one
   keen phrase and lowers cues by 6 dB; Off plays no synthesized sound. Spoken lines are not
   affected, and the setting says so from `settings.sound.off_note`.

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, D12 to D15, live-station and
guardian-switchboard. Fixed in place:

1. **Where the secret word lives (6.2).** Decision: station IndexedDB only. Rejected: D1 or the
   room (a breach or log leak hands scammers the word, and D1 may hold nothing about calls);
   guardian devices (they cannot mask the station's text); not storing it at all (if the parent
   says it near the station, it would reach the model and séance). Storing it locally is what lets
   the station mask it (6.3).
2. **"Hold" was undefined (Glossary, 3.2).** It now names input kinds and what cancels it.
3. **Recording scripts could make the station lie (5.2).** A recorded "we know what's happening"
   would break the "only what is true" rule, so the script is fixed to an always-true request.
4. **Fallback speech could impersonate family (4.2, 4.4).** It speaks as Keen, the operator.
5. **"No sirens" was untestable (8.3).** It is now "pitch never rises within a phrase".
6. **Hang up now during the keen (2.6)** changes the headline instead of opening a second dialog.
7. **Locked audio on séance pages (7.5).** Browsers block audio without a tap; the séance says so.

Checked and left as is:

- **Telegram keen delay.** The 60-second rule can delay the stage-5 taar by up to 60 s after a
  stage-3 taar; the séance shows the card at once from the verdict.
- **Remote families cannot record.** Recording happens on the station device; uploads are banned,
  so a family elsewhere gets the operator fallback.
- **The séance card has two controls (7.1, 7.3).** **Hang up now** is its one action; closing needs
  a separate hold area, because a guardian facing a false alarm must be able to close the card
  without asking the parent to hang up. The station card keeps exactly one control.
- **Off silences tones but not speech (8.4).** The spoken lines are the intervention; Stop
  listening is the way to silence the station.

Open questions for the owner:

1. Is "Hold to close" the right action label, or should it nudge ("Hold: I hung up")?
2. The séance page itself (transcript, lamps, join flow) has no spec yet. Should it get one, or go
   into guardian-switchboard?
3. Should the secret-word step be shown at all for families who are not worried about
   relative-in-trouble scams, or always?
