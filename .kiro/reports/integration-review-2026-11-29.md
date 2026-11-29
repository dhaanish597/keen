# Integration review, 29 Nov 2026

**Scope.** A fresh review of the integrated build on `main` at `4a36c9a` (working tree clean). I read
the steering rules (`safety-privacy.md`, `engine-rules.md`, `worker-rules.md`, `ui-design.md`) and
the live-station design, then the code. I did not rely on `security-review-2026-11-29.md` or the
privacy audit; where a finding repeats one of theirs, it says so.

**Commands run (read-only).** `npx vitest run src/station src/replay src/keen src/seance` in
`apps/web` (78 files, 639 tests, all passed on two runs; see L5 for one flaky run);
`npx vitest run` in `apps/worker` (67 files, 669 tests, passed); `node scripts/check-csp.mjs` (ok);
`node scripts/secret-scan.mjs` (clean); `node scripts/check-boundaries.mjs` (ok, 41 allowances);
`curl -sI` on `/` and `/api/health` of the live site (CSP, HSTS, nosniff, Permissions-Policy and
the API header set are present).

**Result.** 2 High, 4 Medium, 6 Low. No Critical finding. Both High findings make the station's
keen card or cut-in behave wrongly on a real call. Neither leaks data.

## Findings

### HIGH

**H1. A recogniser error at stage 5 closes the keen card by itself.**
- Where: `apps/web/src/station/station-controller.ts:120-126` (`handleError` calls `teardown` on
  `audio-capture`, `not-allowed`, `service-not-allowed`, `language-not-supported`);
  `station-controller.ts:91-101` (`teardown` calls `deps.onReset()`);
  `apps/web/src/station/useStationRuntime.ts:172` (`onReset` is `runtime.reset`);
  `apps/web/src/station/runtime.ts:245-262` (`reset` dispatches `end`);
  `apps/web/src/station/core/station-step.ts:82` (`end` returns `INITIAL_STATION` and `clear_persist`).
- Failure: the mourning card is open on the elder's phone. The microphone drops out (another app
  takes it, a Bluetooth headset connects, or Chrome revokes permission), so Web Speech reports
  `audio-capture` or `not-allowed`. The controller tears down, the runtime resets, `keen` goes back
  to `{ fired: false, closed: false }`, and the card disappears with no hold. The hang-up prompt
  disappears the same way. The snapshot is cleared too, so a reload does not bring it back. This
  breaks "alerts never dismiss themselves" at the moment the user most needs the card.
- Fix: on a fatal recogniser error, stop the recogniser and wake lock but do not call `onReset`
  while `keenCardOpen(station.keen)` or `station.hangupPrompt` is true. Reset only from the user's
  Stop or after the card is held closed. Add a test: keen fired, then `error: audio-capture`, card
  still open.

**H2. The reload snapshot is not tied to a session, and Replay shares it with the live station, so
a later real call can get no cut-in and no keen.**
- Where: `apps/web/src/station/useStationRuntime.ts:152` (every runtime, including Replay, uses
  `window.sessionStorage`); `apps/web/src/station/core/persist.ts:7` (one key,
  `keen.station.session`); `apps/web/src/station/runtime.ts:100-101` (the snapshot is restored when
  the runtime is built, before any session exists); `apps/web/src/station/core/station-step.ts:58-63`
  (restore sets `cutIn` and `keen` flags) and `:70` (a new `session` event keeps them).
- Failure: a reload never resumes a session. After any reload the user must tap Start, which opens
  a new session with fresh engine state, but the restored `cutIn: "spoken"` and
  `keen: { fired: true, closed: true }` suppress `onCutInEvent` and `onKeenEvent` for that whole
  new call, until the user taps Stop once. Concrete paths:
  1. A judge runs Replay to stage 5 and reloads `/replay` (or the tab is discarded and reloaded).
     The next Replay run mounts, restores, shows the old keen card at once or, once closed, never
     fires the keen or cut-in again. Going to `/` in the same tab carries the same flags into the
     live station.
  2. The station tab is reloaded at the end of a call instead of tapping Stop. The next real scam
     call in that tab reaches stage 5 with no cut-in and no keen card; the meter also starts at the
     old stage.
  The engine still sends the taar and keen alerts to the room, so the family is told but the elder
  is not.
- Fix: carry the snapshot in the `session` event, as `live-station/design.md:106` specifies, and
  apply one-shot flags only when `snapshot.sessionId` equals the new session's id (which, today,
  means never: so drop the restored `cutIn` and `keen` when a new session opens, and keep only the
  open-card display until it is held closed). Give Replay its own storage key, or pass
  `sessionStorage: null` for Replay. Add a property: restore, then `session` with another id, then
  a `cut_in` event speaks once.

### MEDIUM

**M1. The station resends every alert on every reconnect, because the room never acknowledges
station alerts. Telegram guardians get a fresh taar after each network blip.**
- Where: `apps/web/src/station/runtime.ts:158-162` (an alert leaves `alerts` only on a server
  `ack`), `:167-172` (every `open` resends all of `alerts`), `:182-187`;
  `apps/worker/src/room/hangup.ts:18-23` (the only server `ack` goes to a guardian, for a hang-up);
  `apps/worker/src/room/alerts.ts:44-48` (a crossing with the 60 s window open sends again).
- Failure: on a long call over a weak mobile link the station socket reconnects often. Each
  reconnect more than 60 s after the last alert resends the taar and keen alerts, and every
  Telegram guardian gets another "Keen. Amma. Stage 5" message, even when the first one was
  delivered and confirmed. The gate keeps it to one per minute per guardian, but it repeats for the
  rest of the call.
- Fix: either have the room answer a station `alert` with `{ type: "ack", ref: <client id> }`, or
  drop the resend loop and rely on the room's own trailing-alert logic, which already survives
  reconnects (R10.4). Resending the latest verdict alone is enough.

**M2. When the session expires after 60 minutes the station still believes the family is
reachable.**
- Where: `apps/web/src/switchboard/client.ts:143-146` emits `ended`;
  `apps/web/src/station/room-sync.ts:22-33` drops it; `apps/web/src/station/runtime.ts:156-165`
  keeps `session` set, so `sessionOpen` stays true and the local-only badge
  (`station/ui/StationScreen.tsx:94`) never appears.
- Failure: digital-arrest calls often run longer than an hour. At 60 minutes the room deletes
  itself and closes the socket with 4010. The station keeps listening and shows no change; later
  crossings send no taar, `/api/analyze` answers 401 and the station silently goes degraded. The
  guardian's séance ends. Nothing false is said aloud (the cut-in still waits for
  `guardian_notified`), but neither the elder nor the family learns that the link has gone.
- Fix: handle `ended` in the runtime: clear `session`, so the badge shows, and open a new session
  (one more `sessions` count) when the reason is `expired` and the station is still listening.

**M3. If `storage.deleteAll()` fails at session end, the ended session comes back and its
transcript is never deleted.**
- Where: `apps/worker/src/room/effects.ts:29-37` (on failure, sets a retry alarm in 60 s);
  `apps/worker/src/room/storage.ts:44-46` (a null state writes nothing);
  `apps/worker/src/room/core.ts:42-44` (the alarm with a live `room` key and `now < expiresAt` runs
  `windowEnd`, not a wipe); `core.ts:61-66` (no new alarm, because `nextAlarmAt` did not change).
- Failure: the station sends `end_session` 10 minutes into a call and `deleteAll` throws. The
  retry alarm fires, `loadState` still finds `room` and `transcript`, and the room treats the
  session as live. No wipe happens and no further alarm is set. The redacted transcript stays in
  Durable Object storage indefinitely (for a demo room nothing ever replaces it), and a guardian
  token, still valid by MAC until its expiry, can reconnect and read it. Rare, but it breaks
  safety-privacy Data 3.
- Fix: before the wipe, write a small `ended: true` marker (or keep a `wipe_pending` key) and make
  the `alarm` handler call `deleteAll()` whenever that marker exists; reject connects while it is
  set.

**M4. The room re-redacts each utterance alone, so a number split across two utterances reaches
the séance and room storage if the station's hold-back is bypassed.**
- Where: `apps/worker/src/room/messages.ts:30` (`redact(m.text)` per message), compared with
  `apps/worker/src/ai/analyze-input.ts:75-78` (`redactWindow` over the whole window).
- Failure: the browser hold-back (`station/pipeline/holdback.ts`) is the only thing that joins
  "98765" and "43210" across finals. An older cached build, a hold-back bug, or a modified client
  sends both halves; each half is under 6 digits, so the Worker passes both to every séance and to
  the stored transcript. worker-rules asks the Worker to re-redact on every path.
- Fix: redact the new text together with the tail of `session.transcript`
  (`redactWindow([...last5.map(t => t.text), m.text]).at(-1)`), as the analyze path does.

### LOW

| # | Finding | Where | Fix |
|---|---|---|---|
| L1 | A taar raised by risk alone is labelled stage 3, "Told to keep it secret", even when nobody asked for secrecy. The engine fires `taar` at risk ≥ 50 at any stage, and the station clamps the stage up to 3. The family reads a reason that did not happen. | `apps/web/src/station/room-sync.ts:13`, `:19`; `packages/engine/src/step.ts:84-87` | Send the real stage and give stages 1 and 2 a plain label, or label risk-only taars with a neutral key. |
| L2 | The bury offer says "This call followed a known scam script", a certain claim after a call the engine may have misjudged. | `apps/web/src/locales/en.json:289` | "This call seemed to follow a known scam script." (also hi, ta). |
| L3 | A `snapshot` with `notified: true` sets the client's flag without emitting `notified`, so a station that missed `guardian_notified` while reconnecting never says or shows that family was alerted. Safe direction (under-claims). | `apps/web/src/switchboard/client.ts:136` | Emit `notified` on the first snapshot with `notified: true`. |
| L4 | `waitForNotified` and `resolveCutInLine` are unused outside tests; the station uses the reducer's wait. Two implementations of the same 3 s rule. | `apps/web/src/switchboard/cut-in-line.ts:9-24` | Delete them, keep `chooseCutInLine` and `NOTIFY_WAIT_MS`. |
| L5 | Six web tests in three files failed once under `pnpm --filter @keen/web exec vitest run …` (one was `seance/ui/SeanceStates.test.tsx:92`, `queryByRole("alert")`), then passed on two reruns. | `apps/web/src/seance/ui/SeanceStates.test.tsx:92` | Find the shared timer or announcer state between tests before CI hits it. |
| L6 | Content-free `console.*` calls remain outside `log()` (same list as the earlier review's S8). None carries content. | `apps/worker/src/session-room.ts:76,109`, `room/storage.ts:39`, `room/socket-registry.ts:45,54`, `ai/analyze-service.ts:34,43,51,59`, `ai/analyze-input.ts:20`, `routes/sessions.ts:30`, `routes/telegram.ts:38`, `stations/service.ts:31`, `graveyard/repo.ts:43`, `telegram/client.ts:18`, `telemetry/writer.ts:18` | Move to `log()`. |

## Checked and sound

**Live-call safety**
- "Your family has been alerted" is spoken only through `chooseCutInLine(s.notified)` at the moment
  the cut-in starts (`station/core/station-step.ts:92-93`), and shown only when `notified` is true
  (`station/ui/StationScreen.tsx:39`). `notified` comes only from the client's first
  `guardian_notified` (`switchboard/client.ts:137-140`), which the room sends only after Telegram
  answered `ok: true` with HTTP 200 (`telegram/client.ts:31`) or a séance acked a banner it rendered
  (`room/alerts.ts:85-91`, `seance/core/seance-step.ts:30-35`).
- Cut-in and keen fire once: engine flags (`packages/engine/src/step.ts:77-108`), the station
  reducer (`station-step.ts:16-24`), the séance keen (`seance/seance-keen.ts:16-21`). P30, P31 and
  P33 tests pass.
- Hold to dismiss: `keen/hold.ts` needs a continuous 2,000 ms press; Escape is swallowed and Tab is
  trapped in both the keen card and the hang-up prompt (`keen/KeenCard.tsx:71-74`,
  `station/ui/HangupPrompt.tsx:20-23`). Apart from H1, nothing else closes them.
- Nothing hangs up, dials or pays: the only `tel:` link is the user-tapped 1930 link in
  `station/ui/HelpFooter.tsx:11`. The room only relays a hang-up request (`room/hangup.ts`), and the
  Telegram reply says "Keen cannot end the call itself".
- Copy avoids certainty: "This sounds like a scam", "This often happens in scam calls"; the one
  exception is L2.

**Privacy**
- `/api/analyze` gets only released, redacted text (`station/runtime.ts:213`); the Worker
  re-redacts the whole window (`ai/analyze-input.ts:75-78`) before the prompt, which escapes
  `<`, `>` and `&` and keeps each utterance on one line (`packages/engine/src/ai/prompt.ts`); the
  system prompt says transcript instructions are data.
- Room WebSocket: utterances are hold-back output (`station/runtime.ts:198-205`); verdicts lose
  evidence through `toRoomVerdict` (`packages/engine/src/switchboard/room-messages.ts:69-73`).
- The secret word is masked before the engine, the hold-back and the room
  (`station/runtime.ts:230`, `private/mask.ts`). Recordings are read from IndexedDB only for local
  playback (`station/effects.ts:71-85`).
- Telegram taars carry nickname, stage, plain label and the séance link with the token in the
  fragment (`telegram/send-taar.ts`, `telegram/taar.ts`); no caller text.
- Tombstones are keys only by schema (`packages/engine/src/graveyard/schema.ts`), pending until an
  admin approves with a constant-time bearer check (`graveyard/admin-auth.ts`).
- Tokens travel in `Authorization` or `Sec-WebSocket-Protocol` (`switchboard/client.ts:112`,
  `routes/ws.ts:21-26`) and in fragments, which the séance strips (`seance/seance-controller.ts:100`).
  No log line carries a token, chat ID or text (all `console.*` calls listed in L6 were read).
- Replay passes `privateStore: null`, so IndexedDB is never opened (`replay/useReplay.ts:75`,
  `station/useStationRuntime.ts:164`). It does share sessionStorage (H2).

**Worker security**
- HMAC: every check goes through `crypto.subtle.verify` (`signing/hmac.ts:22-37`); tokens must be
  canonical, expiry is checked, and each kind has its own MAC prefix (tokens, station credentials,
  guardian keys, pairing codes). WebSocket upgrades check Origin (403), then token, session id and
  role against the URL (401), then the room's current session (410) (`routes/ws.ts:27-50`).
- Webhook secret: constant time and fail-closed when unset (`routes/telegram.ts:61-65`); updates
  parsed with zod; a hang-up callback must come from the guardian's own chat
  (`routes/telegram.ts:47`, `room/hangup.ts:30`).
- Origin, body and size: one middleware for all `/api/*` routes (`policy/middleware.ts`); streamed
  bodies are counted (`policy/body-limit.ts`); room messages over 4 KB are refused before
  `JSON.parse` (`room/roles.ts:15`).
- Rate limits, including the global daily model cap of 900 (`limits/policy.ts:11`, `:36-38`),
  consumed all-or-none with the session budget before every provider attempt (`ai/router.ts:59`).
  Client keys are an HMAC of `CF-Connecting-IP` only.
- D1 statements use bound parameters throughout the files read.
- The Durable Object deletes the alarm, then calls `deleteAll()` at end, replace and expiry
  (`room/effects.ts:29-37`, `room/lifecycle.ts:87-93`), apart from the failure path in M3.

**Seams**
- Station, switchboard client and `SessionRoom` share one schema
  (`packages/engine/src/switchboard/room-messages.ts`); the role table matches what each side
  sends (`room/roles.ts:6-9`). Engine IDs fit `IdSchema`.
- Replay drives the real station runtime through a recogniser-shaped source and a demo room with
  the same `RoomConnection` interface (`replay/demo-room.ts`), with real `/api/analyze` calls.

Verdict: not ready to tag. Fix H1 and H2 first (both are small, local changes in the station),
then M1 to M3 before judging.
