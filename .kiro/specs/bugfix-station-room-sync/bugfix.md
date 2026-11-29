# Bugfix: the station resends alerts on every reconnect (M1) and ignores the end of its session (M2)

Source: `.kiro/reports/integration-review-2026-11-29.md`, findings M1 and M2. Related specs: `live-station`,
`guardian-switchboard` (R10.4 trailing alerts), `the-keen`.

## Current behaviour
- M1: an alert leaves the station's `alerts` map only when the room sends an `ack` for it, and the room never does that
  for station alerts. Every reconnect resends every alert. After more than 60 s the room's alert gate lets them through,
  and every Telegram guardian gets another taar after each network blip.
- M2: when the room ends the session (the 60-minute alarm, or a replaced session) the switchboard client emits `ended`.
  `room-sync.ts` drops it and the runtime keeps its session. The "no family link" badge never shows, `/api/analyze`
  answers 401 and the station goes quietly degraded, and the family's view has ended without anyone saying so.

## Expected behaviour
1. M1: the station resends an alert only while no guardian has been notified, and at most once per 60 s window. An alert
   that never left the device (the socket was down) is sent at the next open. A `guardian_notified`, or a snapshot with
   `notified: true`, retires the alerts the room already holds. The latest verdict is still resent. The room's `alertId`
   is its own, so a notification cannot be matched to one station alert; that is why the rule works on "any guardian
   notified". (Station-side fix, see Decision below.)
2. M2: on `ended` the runtime clears its session, so `sessionOpen` is false and the offline badge shows. If the station
   is still listening and the reason is `expired`, it opens a new session quietly (one more session of the daily
   limit). If that fails, the badge stays. A session ended by the user's own Stop does not reopen.
3. The cut-in and the keen are not repeated when a new session opens (one-shot flags belong to the call).

## Decision (M1)
Station-side. Another lane owns `apps/worker/src/room/**`, so an `ack` for station alerts cannot be added now, and the
station can already tell when an alert was delivered (`guardian_notified`). Rejected: dropping the resend loop. The
room's trailing alert survives reconnects only while its socket stays in the same room; an alert sent while the socket
was down is lost without a resend, and a lost taar is worse than a repeated one.

## Unchanged behaviour
- The room's own alert gate (one per guardian per 60 s) is not touched.
- `ack` from the room still removes an alert.
- Verdict and utterance sending is unchanged.

## Root cause
- `apps/web/src/station/runtime.ts:158-162` (an alert leaves `alerts` only on a server `ack`), `:167-172` (every
  `open` resends all of `alerts`), `:182-187`.
- `apps/worker/src/room/hangup.ts:18-23` is the only server `ack`, and it goes to a guardian.
- `apps/web/src/switchboard/client.ts:143-146` emits `ended`; `apps/web/src/station/room-sync.ts:22-33` returns no
  station event for it, and `runtime.ts:156-165` never clears `session`.
