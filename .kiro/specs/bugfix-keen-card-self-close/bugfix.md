# Bugfix: a recogniser error closes the keen card by itself (H1)

Source: `.kiro/reports/integration-review-2026-11-29.md`, finding H1. Related specs: `live-station`, `the-keen`.
Requirements touched: safety-privacy "Alerts cannot be dismissed by accident (hold to dismiss) and never dismiss
themselves"; the-keen R3 (hold to close); live-station R3.3 (microphone loss) and R7 (the hang-up prompt).

## Current behaviour
The mourning card, or the "Please hang up now" prompt, is open on the station. The microphone drops out (another app
takes it, a headset connects, Chrome revokes permission). Web Speech reports `audio-capture`, `not-allowed`,
`service-not-allowed` or `language-not-supported`. The card or prompt disappears with no hold, and a reload does not
bring it back. The person loses the card at the moment the family is trying to reach them.

## Expected behaviour
1. On a fatal recogniser error while the keen card or the hang-up prompt is open, the station stops the recogniser and
   releases the wake lock, and keeps the card and prompt open. The session room stays connected so that the family can
   still reach the station.
2. A calm note says that listening stopped (`station.listening.stopped`, one short line).
3. The station resets only when the user taps Stop, or after the card and the prompt have been held closed (2 s).
4. If the user taps Start while the card is held open, listening restarts on the same session. It does not open a second one.
5. Regression property (station level P34): for any sequence of speech, hang-up requests, recogniser errors,
   reconnects and ticks, the keen card and the hang-up prompt close only through a completed hold (`closeKeen`,
   `dismissHangup`) or the user's Stop.

## Unchanged behaviour
- With no card or prompt open, a fatal error still stops listening and resets the station, as before (R3.3).
- `network` errors still only show the offline note.
- The hold itself (`keen/hold.ts`, P34 at component level) is not changed.
- Nothing hangs up, dials or pays; the note makes no claim about the family.

## Root cause
- `apps/web/src/station/station-controller.ts:120-126` (`handleError`) calls `teardown` for every fatal code.
- `station-controller.ts:91-101` (`teardown`) calls `deps.onReset()`.
- `apps/web/src/station/useStationRuntime.ts:172` wires `onReset` to `runtime.reset`.
- `apps/web/src/station/runtime.ts:245-262` (`reset`) dispatches `end`, and `core/station-step.ts:82` answers `end`
  with `INITIAL_STATION` and `clear_persist`. The controller does not know that a card or prompt is open.
