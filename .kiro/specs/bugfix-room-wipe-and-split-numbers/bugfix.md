# Bugfix: a failed room wipe, and a number split across utterances

Source: `.kiro/reports/integration-review-2026-11-29.md`, findings M3, M4 and L1 (room and Worker
code only). Requirements it touches: guardian-switchboard R15.1, R15.2, R18.3 and R11.1;
safety-privacy Data 1 and 3; worker-rules "Session room" and "AI router". Property catalogue:
P18, P24 and P27 (pbt-honesty.md), plus the two new properties named below.

## Bug 1 (M3). A failed `deleteAll()` leaves the ended session alive

### Current behaviour
1. The station sends `end_session`, a newer session replaces this one, or the 60-minute alarm
   fires. The room sends `session_ended`, closes every socket and calls `storage.deleteAll()`.
2. If `deleteAll()` throws, the room sets a retry alarm 60 s later and writes nothing else.
3. The data is still in storage: the `room` and `transcript` keys. When the retry alarm fires,
   `loadState` finds `room`, the reducer sees a live session with `now < expiresAt` and runs
   `windowEnd` (trailing alerts), not a wipe. No new alarm is set, because `nextAlarmAt` did not
   change.
4. The redacted transcript stays in Durable Object storage until `expiresAt` (up to 60 minutes),
   and for a demo room until something replaces it. A guardian token is valid by MAC until its
   expiry, so the guardian can reconnect to the ended room: `fetch` finds a live state and gives
   that guardian a snapshot with the transcript.

### Expected behaviour
1. Before the wipe, the room stores a `wipe_pending` marker. The marker means "this session has
   ended".
2. While the marker exists, the room is ended: `loadState` is not consulted for a live session,
   every connection, message and RPC answers as an empty room does (R15.2), and `isLive` and
   `liveFor` answer false and null.
3. The alarm handler calls `deleteAll()` whenever the marker exists, whatever the clock says.
   `deleteAll()` removes the marker together with the data.
4. If `deleteAll()` fails again, the room sets another retry alarm 60 s later, and so on until a
   delete succeeds. Retries are spaced by 60 s, never in a tight loop.
5. A new `init` for the same room while the marker exists first wipes, then starts the new
   session. If that wipe fails, the new session's save overwrites `room` and `transcript` and
   removes the marker, so the new session is not wiped by the old one's retry.

### Unchanged behaviour
- Order of effects at session end: sockets first, alarm deleted, then `deleteAll()` (R15.1).
- A successful wipe leaves no marker and no alarm; a room with no session still ignores an alarm.
- `end_session` from a non-station socket is still refused. Replace still sends reason `replaced`.
- The reducer stays pure (no clock, no I/O); the marker reaches it through `StepEnv`.

### Root cause
- `apps/worker/src/room/effects.ts:29-37` (`wipe`): on failure it only sets a 60 s alarm and
  records nothing that says the session ended.
- `apps/worker/src/room/storage.ts:33-43` (`loadState`): returns the surviving `room` as a live
  session.
- `apps/worker/src/room/core.ts:42-44` (`alarm`): with a live state and `now < expiresAt` it calls
  `windowEnd`; `core.ts:61-66` sets no alarm because `nextAlarmAt` is unchanged.
- `apps/worker/src/session-room.ts:49-50` (`fetch`): accepts a guardian for the surviving state.

## Bug 2 (M4). The room redacts each utterance alone

### Current behaviour
`apps/worker/src/room/messages.ts:30` calls `redact(m.text)` on one message. A number split over
two utterances ("98765" then "43210") has two halves under six digits, so both pass. The séance
and the stored transcript get both halves. `/api/analyze` redacts the whole window with
`redactWindow` (`apps/worker/src/ai/analyze-input.ts:75-78`), so the room is weaker than the model
path. The station's hold-back (`station/pipeline/holdback.ts`) normally joins the halves first, so
this shows only when the hold-back is bypassed: an older cached build, a hold-back bug or a
modified client.

### Expected behaviour
1. The room redacts each incoming utterance together with the tail of the stored transcript
   (the last 5 lines), using `redactWindow`, and takes the last element for the new line.
2. When the new line completes a run, the earlier lines of that run are redacted in storage too,
   so a guardian who connects later (snapshot) never reads the completed number.
3. Every séance-bound `utterance` message and every stored line is a fixed point of window
   redaction against what was sent before it.
4. Ordinary text, and text with no number across a boundary, is unchanged (P13, P24).

### Unchanged behaviour
- Per-message limits: 500 characters, 50 stored lines, 4 KB per socket message.
- A single utterance with its own long run is redacted exactly as before.
- The station still gets no `utterance` echo; verdicts still carry no evidence.

### Known limit (also stated in docs/PRIVACY.md)
A séance that is connected when the first half arrives has already received it, and the room
cannot take a sent message back. That half is at most 5 digits, the same short-number limit as in
"What redaction does not catch". The room never sends the completed number, and storage and later
snapshots never hold it.

### Root cause
`apps/worker/src/room/messages.ts:29-33` (`onUtterance`): `redact` sees one text; there is no
window.

## Bug 3 (L1). A risk-only taar is labelled "Told to keep it secret"

### Current behaviour
The engine fires `taar` at risk ≥ 50 at any stage. The station clamps the alert stage up to 3
(`apps/web/src/station/room-sync.ts:13`), and the room labels the Telegram taar `stage.3.plain`
("Told to keep it secret") even if nobody asked for secrecy and the verdict says stage 1 or 2.

### Expected behaviour
1. The taar the room sends over Telegram names the stage of the room's latest verdict while that
   stage is 1 or 2, with its own plain label (`stage.1.plain`, `stage.2.plain`). From stage 3 up,
   and when there is no verdict yet, the alert's own stage is used.
2. The 60 s alert gate, trailing alerts, late-join crossings and the séance alert are unchanged:
   they still use the crossing stage (3, 4 or 5).
3. The keen alert is unchanged.

### Not fixed here (other lanes)
- `apps/web/src/station/room-sync.ts:13` should stop clamping and `apps/web/src/seance/core/
  seance-state.ts:11` (`Taar.stage: 3 | 4 | 5`) should widen; then the wire `alert` can carry the
  true stage to the séance too. Both files belong to other lanes in this round.

### Root cause
`apps/worker/src/room/alerts.ts:11` (`asStage` clamps to 3..5) and `:22-30` (`deliver` labels
every taar from the clamped stage).

## Regression properties
| ID | Property | Requirement |
|---|---|---|
| P18b | For any sequence of room events after a failed `deleteAll()` (connects, messages, RPC calls, alarms that fail zero or more times), no guardian socket is accepted and no `transcript` is read until a delete succeeds; after the first successful delete storage holds no key | R15.1, R15.2 |
| P24b | For any split of a run of 6 or more digits across 2 or 3 consecutive utterances (generator `splitWindow` from the engine's redaction tests), no séance-bound `utterance` message and no stored line holds the completed run, and each is a fixed point of `redactWindow` against the lines before it | safety-privacy Data 1 |
| P27b | For any verdict stage and alert stage, the Telegram taar names the verdict's stage while it is 1 or 2, else the alert's stage | R11.1 |

Counterexamples are fixed regression examples next to each property (pbt-honesty).

## Acceptance
- The regression tests fail on the commit before the fix and pass after it.
- Reducer, effect, storage and Durable Object tests pass in `apps/worker` (`vitest run` and
  `test:do`); `pnpm typecheck`, `check-size` and `check-boundaries` pass.
