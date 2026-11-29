# Bugfix: the reload snapshot is not tied to a session, and Replay shares it (H2)

Source: `.kiro/reports/integration-review-2026-11-29.md`, finding H2. Related specs: `live-station` (design.md:106,
decision 3), `the-keen`, `replay-graveyard`.
Requirements touched: live-station R7 (stage never goes down in a session), R8.1 and R8.2 (cut-in once), the-keen R1
(the keen once); properties P29, P30, P33.

## Current behaviour
- A reload never resumes a session: the user taps Start and a new session opens with a fresh engine. The restored
  snapshot still sets `cutIn: "spoken"` and `keen: { fired: true, closed: true }`, so `onCutInEvent` and `onKeenEvent`
  do nothing for the whole new call, and the meter starts at the old stage. The engine still alerts the family, so the
  family is told and the elder is not.
- Replay uses the same `sessionStorage` key as the live station. A judge who reloads `/replay`, or goes to `/` in the
  same tab, carries Replay's flags into the next real call.

## Expected behaviour
1. The restored snapshot keeps its `sessionId`. When a session opens, the one-shot flags (cut-in, keen) and the stage
   apply only if the new session's id equals the snapshot's id. Otherwise they are dropped: stage 0, cut-in unused,
   keen unused.
2. The one exception is an open keen card (`fired` and not `closed`). It stays on screen after a reload, and after a
   foreign session opens, until it is held closed. Closing it then leaves the keen unused for the new call.
3. If the new call reaches the keen while a carried card is still open, that card becomes this call's keen (once).
4. Replay keeps no reload snapshot (`keepSnapshot: false`), so Replay and the live station never share one. A replay is
   never resumed, so nothing is lost; an own key would only have left a stale card behind a reload of `/replay`.
5. Regression property: restore, then a `session` with another id, then `cut_in` and `keen` events, speaks the cut-in
   exactly once (P30) and fires the keen exactly once (P33). With the same id, a restored `spoken` or `fired` status
   still never speaks again.

6. (Follow-up, task 4.) An idle station, one whose snapshot has no live session, shows stage 0 and risk 0: the meter, the rite
   card, the frame border and the announced stage. The snapshot's stage waits in `carriedStage` and counts only if a session with
   the snapshot's own id opens. An open keen card (`fired` and not `closed`) is the one thing that stays, and then the screen is
   the card alone. The spent flags (cut-in `spoken`, keen `fired` and `closed`) are still kept, so a restored line never speaks
   again for the same session, and a closed keen no longer draws the stage-5 frame on an idle station.
   Regression property P29b: for any snapshot and any events that open no session, the meter shows 0, nothing speaks, and the card
   shows only if it was open.

## Unchanged behaviour
- With no session event in between, a restored snapshot seeds the one-shot flags as before. The stage is held back (item 6) and
  returns for a session with the same id, so P29 holds within every session.
- The snapshot holds ids, booleans and the stage only: no transcript, no engine state.
- `end` still clears the snapshot.

## Root cause
- `apps/web/src/station/useStationRuntime.ts:152`: every runtime, Replay included, passes `window.sessionStorage`.
- `apps/web/src/station/core/persist.ts:7`: one key, `keen.station.session`.
- `apps/web/src/station/runtime.ts:100-101`: the snapshot is restored when the runtime is built, before any session.
- Follow-up (item 6): `station-step.ts` `onRestore` copied the snapshot's stage into `displayedStage`, and `StationScreen.tsx:118`
  drew the stage-5 frame for any `keen.fired`, so an idle station after a reload still showed the old meter, rite card and border
  until Start was tapped.
- `apps/web/src/station/core/station-step.ts:58-63`: `restore` sets `cutIn` and `keen`; `:70`: a `session` event keeps them
  and ignores the id.
