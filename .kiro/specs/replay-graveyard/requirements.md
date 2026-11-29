# Requirements: Replay and Graveyard

## Introduction

**Replay** is the judge path. `/replay` plays a written demo call turn by turn, speaks the caller's
lines with `speechSynthesis`, and feeds every turn through the real pipeline: browser redaction,
the engine `step`, `/api/analyze` with a demo session token, and a real switchboard room with the
demo guardian in a second tab. The real cut-in, taar and keen fire. **Graveyard (minimal)** lets a
station bury a caught script as a tombstone built only from stage labels and explanation keys;
the owner approves it before `/graveyard` shows it. **Rehearsal-lite** (optional) lets a user
practise against one ghost caller per language. The station itself is live-station's; the room,
tokens and demo sessions are guardian-switchboard's; the stage-5 card is the-keen's.
Requirements-First; correctness properties are in `design.md`.

## Glossary

- **Demo script**: a purpose-written synthetic call in `packages/corpus/demo/demo.jsonl`, following
  SCHEMA.md plus a `demo` block. Never in `data/` and never a lexicon or prompt source.
- **Replay run**: one play of one demo script in one demo session.
- **Scripted source**: an object with the recogniser's interface that emits each turn as a final.
- **Engine trace**: per step, the accepted signals (type, source, confidence, evidence), verdict,
  and for each analyze call its provider, model, latency, outcome and `degraded` flag.
- **Call summary**: numbers, enums and keys taken from engine state when a call ends; no text.
- **Tombstone**: a call summary submitted to `POST /api/graveyard`; `pending` until approved.
- **Stage trail**: stages in the order their first signal appeared, each once.
- **Owner**: the holder of `GRAVEYARD_ADMIN_TOKEN` (Keychain `keen.GRAVEYARD_ADMIN_TOKEN`).

## Requirements

### Requirement 1: Demo scripts

**User Story:** As the owner, I want a few calls written for the demo, so that Replay is short,
honest and never touches the evaluation data.

#### Acceptance Criteria

1. THE demo set SHALL hold 3 or 4 scripts with ids `demo-<family>-<lang>-<nn>` or
   `demo-benign-<kind>-<lang>-<nn>`: digital arrest (en, stage 5, the default), bank KYC (hi, stage
   5), courier/customs (ta, stage 4 or 5), and a benign bank callback (en, below the cut-in).
2. EACH demo script SHALL pass `DemoScriptSchema` (SCHEMA.md fields plus `demo: { titleKey,
   expected: { maxStage, cutIn, keen } }`), have at most 10 caller turns, and an estimated run of
   at most 75 s at 2×.
3. `pnpm validate-demo` SHALL fail IF a demo id or turn text appears in `data/all/`, a lexicon or
   prompt cites a demo id, or a lexicon-only replay through `step` misses `expected`; CI runs it.
4. THE web build SHALL include only demo scripts with `review: "done"`, AND Replay SHALL read no
   file under `packages/corpus/data/`.

### Requirement 2: The Replay page and the family view

**User Story:** As a judge, I want to pick a call, open the guardian view in a second tab, and see
at all times that it is a replay, so that I know exactly what I am watching.

#### Acceptance Criteria

1. `/replay` SHALL list the shipped demo scripts by title, family and language, default first, and
   SHALL need no login, setup, consent screen or microphone; it SHALL say that the script's
   redacted text goes to Groq or Workers AI, and SHALL make no accuracy claim.
2. THE label `replay.label` ("Replay: real engine, recorded call") and `replay.label.detail` ("A
   written practice call, spoken by your browser.") SHALL stay visible at every stage, including
   while the keen card or hang-up prompt is open.
3. WHEN a script is chosen, THE page SHALL create a demo session (`POST /api/sessions`, mode
   `demo`), open the station socket, and offer **Open the family view** (opens `demoGuardianUrl` in
   a new tab on that tap), "Copy link", a QR code, and "Play without family view".
4. IF the session cannot be created (429 or offline), THEN THE page SHALL say so calmly and offer a
   local-only run with the degraded badge, labelled `replay.local_only`.
5. THE page SHALL work at 360 px and on desktop (station and timeline side by side), WCAG 2.2 AA.

### Requirement 3: Timeline playback

**User Story:** As a judge, I want to hear and read the call as it unfolds, at a speed I control,
so that I can follow it in the time I have.

#### Acceptance Criteria

1. THE timeline SHALL start turn i at `(t_i − t_{i−1}) / speed` of play time (pauses excluded)
   after turn i−1 started, or 300 ms after its speech ended, whichever is later, and SHALL emit
   each turn once, in order (P42).
2. THE page SHALL speak caller turns with a `speechSynthesis` voice for the script language at rate
   1.0 (1×) or 1.5 (2×), show each turn's text as it starts, and show user turns as text only.
3. WHERE Sound is Off or no voice exists, THE timeline SHALL show the text for `0.4 s × words /
   speed` instead of speaking.
4. THE controls SHALL offer Play, Pause, 1× and 2× (default 2×), and End, each ≥ 56 px; a speed
   change applies from the next turn.
5. WHILE the station is speaking, its hang-up prompt is open, or its keen card is open, THE timeline
   SHALL pause; WHEN the prompt or card closes, THE page SHALL offer Continue or End with
   `replay.paused.real_call` ("In a real call, this is where she hangs up.").
6. FROM opening `/replay` to the keen card on both tabs, the default script at 2× SHALL take at most
   120 s, including opening the family view and one Hang up now press, measured in E2E with a fake
   `speechSynthesis` and once by the owner with real Chrome voices (logged in docs/KIRO_LOG.md).

### Requirement 4: The real pipeline

**User Story:** As a judge, I want Replay to run the same code as a live call, so that what I see is
what a family would get.

#### Acceptance Criteria

1. THE Replay SHALL run live-station's `useStation` with the scripted source in place of the
   recogniser, so that each turn passes the hold-back, `redact`/`redactWindow`, `step`, the analyze
   scheduler and the room exactly as a final does.
2. THE Replay SHALL use no secret word, no family voice line and, except under 5.3, no station
   credential.
3. THE Replay SHALL make at most 8 analyze calls per run, with the station token of its demo session.
4. THE engine, the analyze route and the room SHALL not know a call is a Replay, except through the
   demo session mode the switchboard already has.

### Requirement 5: Real events and Telegram

**User Story:** As a judge, I want to see the real cut-in, taar and keen, so that I can trust that
they work on a live call.

#### Acceptance Criteria

1. WHEN the engine emits `cut_in`, `taar` or `keen`, THE station SHALL act as on a live call: speak
   the cut-in (alerted line only after `guardian_notified`), send the alert to the demo room, and
   open the keen card on the station and the demo séance.
2. WHEN the demo séance presses **Hang up now**, THE station SHALL show its prompt and THE timeline
   SHALL pause by 3.5.
3. (Blocked on a switchboard change) WHERE the device holds a station credential and the user turns
   on `replay.telegram` (off by default, with a confirmation), THE Replay SHALL send its taar to the
   station's paired Telegram guardians with the practice text `taar.telegram.replay`; otherwise
   Replay SHALL send nothing to Telegram.

### Requirement 6: What the engine saw

**User Story:** As a judge, I want to see the signals, provider and timing behind each verdict, so
that I can tell real model calls from the fallback.

#### Acceptance Criteria

1. THE panel `replay.engine` SHALL list, per turn, the engine trace: accepted signals with type,
   source, confidence and evidence; the verdict's stage, risk and explanation keys; and for each
   analyze call the provider, model, latency in ms, outcome and `degraded` flag.
2. THE panel SHALL be closed by default on phones, open on desktop, and its text SHALL come from
   the same trace objects the station used, never a second computation.
3. THE panel SHALL show a lexicon-only answer as `replay.engine.degraded`, never as a model answer.

### Requirement 7: Bury this script

**User Story:** As a user who got through a scam call, I want to add it to the graveyard without
sharing my words, so that others can learn from it.

#### Acceptance Criteria

1. WHEN a live call or Replay run ends with displayed stage ≥ 3, THE station SHALL build a call
   summary from engine state before dropping the transcript, keep it in memory only for at most 10
   minutes, and offer **Bury this script** with "Not now".
2. THE tombstone SHALL hold only: family (the guess from `guessFamily`, editable from the 8 families
   or `unknown`), max stage, stage trail, 1 to 3 explanation keys, language, day (`YYYY-MM-DD`,
   India time), and source `live` or `replay` (P43).
3. THE station SHALL show the tombstone exactly as `/graveyard` would before sending, with
   `graveyard.bury.only_this` ("Only this card is sent. No words from the call.").
4. WHEN the user taps Send, THE station SHALL `POST /api/graveyard` with its session token and show
   `graveyard.bury.pending` ("Sent for review.").

### Requirement 8: Graveyard API and storage

**User Story:** As the owner, I want submissions checked and limited, so that the graveyard holds
no text and cannot be flooded.

#### Acceptance Criteria

1. THE migration `apps/worker/migrations/0004_tombstones.sql` SHALL create `tombstones` with exactly
   the columns in `design.md` and `status IN ('pending', 'approved')`; it SHALL hold no text field,
   session ID, station ID, IP or time finer than a day.
2. `POST /api/graveyard` SHALL require a valid station-role session token and a body that passes the
   strict `TombstoneSubmitSchema`; IF a field is extra, free text, out of its closed set, or the day
   is not within one day of today (India time), THEN 400.
3. THE route SHALL admit at most 1 tombstone per session and 5 per client key per day, else 429.
4. THE daily cron SHALL delete pending tombstones older than 30 days.

### Requirement 9: Owner approval

**User Story:** As the owner, I want to approve each tombstone before it is public, so that nothing
reaches the page without review.

#### Acceptance Criteria

1. `GET /api/graveyard/pending`, `POST /api/graveyard/:id/approve` and `POST
   /api/graveyard/:id/reject` (deletes) SHALL require `Authorization: Bearer` equal to
   `GRAVEYARD_ADMIN_TOKEN`, compared in constant time; otherwise 401 with no change (P44).
2. IF the secret is not configured, THEN the admin routes SHALL answer 503; admin requests SHALL be
   limited to 60 per client key per hour, counted before the token is compared.
3. `node scripts/graveyard.mjs list | approve <id> | reject <id> [--url]` SHALL read the token with
   `scripts/lib/keychain.mjs` (whose `SECRET_NAMES` gains `GRAVEYARD_ADMIN_TOKEN`), print no secret,
   and exit 1 naming the Keychain entry when it is missing.

### Requirement 10: The public graveyard

**User Story:** As a visitor, I want to see the scripts Keen caught, so that I recognise them.

#### Acceptance Criteria

1. `GET /api/graveyard` SHALL return only approved tombstones, newest day first, 20 per page with a
   cursor, cacheable for 300 s.
2. `/graveyard` SHALL render each as a mourning-card tombstone (Night Exchange: paper, black border,
   five lamps with the trail order, plain stage label, explanation lines, day in mono, "From a
   Replay" for replays) in the viewer's language, from keys only.
3. THE page SHALL show an empty state, need no login, and meet WCAG 2.2 AA at 360 px.

### Requirement 11 (optional, Should): Rehearsal-lite

**User Story:** As someone who runs awareness sessions, I want a short practice call, so that people
rehearse the words before a real call.

#### Acceptance Criteria

1. `/rehearsal` SHALL offer one ghost per language: a train scam script with `review: "done"`, from
   the family most often buried in approved tombstones, else a fixed default; labelled
   `rehearsal.label` ("Practice call. Not real.").
2. AFTER each caller turn with a stage mark, THE page SHALL offer three cards: that stage's rite
   card, a risky reply and "Hang up"; "Hang up" SHALL end the rehearsal.
3. THE score SHALL be an integer in [0, 100] from `rehearsalScore`, AND adding a safe behaviour SHALL
   never lower it (P20); feedback SHALL be kind and never blaming.
4. Rehearsal SHALL open no session, call no model and send no taar; its only request SHALL be one
   cached `GET /api/graveyard`, and offline it SHALL use the default ghost.

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, D12 to D40, the four related specs and
SCHEMA.md. Decision on demo scripts (1.1): **purpose-written scripts in `packages/corpus/demo/`**.
Train scripts built the lexicons and the prompt examples, so replaying one would show the engine on
text it was built from; the split is random and runs once, so length and family are not ours to
pick; demo needs a `demo` block. Rejected: train (flattering, uncontrolled), dev (used for tuning),
heldout (forbidden). The cost: 1.3 lets demo text be adjusted until the lexicon catches it, which is
fine only because Replay publishes no numbers (2.1).

Fixed in place: "recorded call" now has an honest detail line (2.2); Telegram in Replay (5.3) would
send a real-looking taar to family about a fake call, so it is opt-in, marked practice, and blocked
until the switchboard lets a demo session name a station (today demo rooms have no D1 guardians);
the tombstone summary is stored as keys, rendered per viewer, so no paraphrase text is stored
(7.2); burying needs engine state, which Stop listening drops (live-station 3.5), so 7.1 builds the
summary first; the timeline pauses at the prompt and the keen card, which are modal (3.5).

**Quota risk (4.3, 3.6).** Groq serves under 4 calls a minute for all users together (D40) and
Workers AI runs at about 2.5 to 2.8 s against a 2.5 s budget (D39). A 75 s run at 2× with 8 calls
will often fall to Workers AI or lexicon-only. 1.3 makes the lexicon path reach every expected
stage, and 6.3 shows the fallback honestly, but a judge may see the degraded badge.

Open questions for the owner:

1. Accept that the judge may see degraded answers at 2×, or default to 1× (about 150 s)?
2. Approve the switchboard change for 5.3, or drop Telegram from Replay?
3. Who writes and reviews the hi and ta demo scripts before the demo build?
4. `guessFamily` needs a new `lexicon/families.json` from train (engine lane). Agree?
5. `useStation` must accept an injected recogniser and an `onTrace` hook (live-station 5.4).
