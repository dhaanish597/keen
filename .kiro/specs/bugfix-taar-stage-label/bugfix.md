# Bugfix: a risk-only taar tells the family a reason that did not happen (L1)
Source: `.kiro/reports/integration-review-2026-11-29.md`, finding L1. Related specs: `guardian-switchboard` (R10, R11),
`seance-view` (R6.3), `live-station`, `scam-engine` (thresholds). Requirements touched: guardian-switchboard R10.1 to R10.3,
R11.1, R11.2; seance-view R6.3; safety-privacy ("Keen never claims certainty", "say only what is true at that moment").
Properties: P17, P27, P29, P39, new P62.

## Current behaviour
- The engine fires `taar` at stage >= 3 **or** risk >= 50 (`packages/engine/src/step.ts:84-87`). Stage 2 plus enough
  weight reaches risk 50 (for example AUTHORITY_CLAIM, ACCUSATION, VERIFICATION_PRETEXT and EMOTIONAL_LEVER: 60), so a taar
  can fire at stage 1 or 2, and in principle at stage 0.
- The station clamps the alert stage to 3..5 (`apps/web/src/station/room-sync.ts:13`, `:19`), the message schema accepts only
  3, 4 or 5 and the label keys `stage.3.plain` to `stage.5.plain` (`packages/engine/src/switchboard/room-messages.ts:11`, `:22`,
  `:40-41`), and the séance keeps `stage: 3 | 4 | 5` (`apps/web/src/seance/core/seance-state.ts:11`).
- So a risk-only taar at stage 2 reaches the guardian's séance as "Stage 3: Told to keep it secret", although nobody asked for
  secrecy. The séance lamps also jump to stage 3 (`seance-server.ts:41`) and the guardian jacks ring.
- The Worker already patched the Telegram side only (`apps/worker/src/room/alerts.ts`, `shownStage`, from
  `bugfix-room-wipe-and-split-numbers` T3.1): Telegram names stage 1 or 2, the séance socket alert and the banner still say 3.
  Two rules disagree about the same alert.

## Expected behaviour
1. One rule, used by the station, the schema, the room, Telegram and the séance: **an alert carries the real stage of the
   verdict at the moment the taar fired, 0 to 5.** The label key is `stage.<n>.plain` for 1 to 5 and the neutral key
   `taar.label.risk` ("Signs of a scam call") for stage 0 (risk only, no stage yet). The keen stays stage 5.
2. `AlertStageSchema` accepts 0..5. An `alert` server message carries a `labelKey` that equals the one label of its stage;
   any other pairing is a schema error. A client alert with stage 6, or a non-integer, is still `bad_message`.
3. The séance banner names that label. For stage 0 the banner and the Telegram text carry no stage number: `seance.taar.risk`
   ("Taar. {nickname}. {label}.") and `taar.telegram.risk` ("Taar. {nickname}. {label}. Join now STOP"). hi and ta drafts are
   added to `pending.json` until the owner reviews them.
4. The séance lamps follow the real stage, so a stage 2 taar does not light lamp 3 or ring the jacks.
5. The room's 60 s rule is unchanged: at most one alert per guardian per 60 s (including across reconnects), a trailing alert
   carries the highest stage crossed meanwhile, an unconfirmed alert is resent at most once per stage. A stage 0 crossing counts
   as a crossing, so a guardian who joins after it still gets an alert (R10.5).
6. Regression property (P62, must fail on the unfixed code): for any sequence of utterance signals run through the real engine
   where the taar fires, the alert the station sends has `stage` equal to the verdict's stage at that moment, and the label key
   the room sends to a séance and the stage and label Telegram names equal that stage's plain label (or `taar.label.risk` at 0).

## Unchanged behaviour
- A taar at stage 3, 4 or 5 reads exactly as before (the same stage, the same label, the same Telegram text), and a keen alert is
  stage 5 whatever the verdict stage was.
- The gate: one alert per guardian per 60 s (P17), no caller text in a taar (P27), a pairing code works once, an unpaired guardian
  gets no taar (P28).
- The séance still shows a higher alert in place of a lower one and never dismisses the banner itself.
- Alerts carry no evidence and no caller text; only a number and one of six label keys cross the room.

## Root cause
- `apps/web/src/station/room-sync.ts:13,19`: `clampStage` raises 0 to 2 up to 3.
- `packages/engine/src/switchboard/room-messages.ts:11,22,40-41`: the schema cannot say 0, 1 or 2, so the clamp was "needed".
- `apps/worker/src/room/alerts.ts:11` (`asStage`), `:27` (`shownStage`): the room clamps again and patches Telegram only.
- `apps/worker/src/room/lifecycle.ts:26`: a late join is alerted only when the highest crossed stage is >= 3, which was true for
  every taar only because of the clamp.
- `apps/web/src/seance/core/seance-state.ts:11`, `seance-server.ts:38-41`, `ui/TaarBanner.tsx:16`: the séance assumes 3..5.

## Design notes
- `alertLabelKey(stage)` lives in `packages/engine/src/switchboard/room-messages.ts` and is the only place that maps a stage to
  its label key.
- Room state uses -1 for "no alert yet" in `highestCrossedStage`, `lastAlertStage` and `resentStage`, because 0 is now a real alert
  stage. `storage.ts` accepts -1. A room stored before this change holds 0 there; at worst a guardian who joins during the
  deploy minutes gets one alert early (it says "Signs of a scam call"). Sessions last 60 minutes at most, so no migration.
