# Design: Séance view

## Overview

The séance follows the station's shape: **adapters** (socket client, storage, fetch, timers,
`matchMedia`), **pure cores** that decide, and **screens** that render. One reducer,
`seanceStep`, turns server messages, connection changes, presses and ticks into séance state and
effects. Every rule a property checks (transcript content, the hang-up gate, the meter, the
atmosphere limits) lives in a pure core, so the properties run without a browser.

Names used and not redefined: `redact`, `matchUtterance`, `ENGINE_CONFIG`, `ServerMessageSchema`,
`RoomVerdictSchema`, `SessionIdSchema`, `LangSchema` (engine); `SwitchboardClient`, guardian
store, `GuardianLiveResponseSchema`, `verifyToken`, `CounterStore`, `clientKey`
(guardian-switchboard, ai-signal-layer); `SeanceKeen`, `seanceKeenStep`, `KeenCard`
(the-keen); `t`, `I18nProvider`, settings store, `HelpFooter` (live-station).

## Architecture

```
Telegram / pair page / Replay tab ─▶ /seance/<sid>#t=… ─▶ route.ts ─▶ token-store (session | memory)
/seance (standby) ─▶ standby.ts ─ GET /api/guardian/live per key (≤ 20 s, visible only) ─┘
                                        │
SwitchboardClient(role guardian) ◀══ ws keen.v1 ══▶ SessionRoom (snapshot + seance meta, presence)
        │ ServerMessage                                   ▲ hangup_request, ack
        ▼                                                 │
   seanceStep (pure) ──▶ effects: send_ack, send_hangup, persist, clear_token, announce, check_status
        │ state                                    check_status ─▶ GET /api/seance/status
        ▼
   SeancePage ─ Header · Meter · RiskPanel · Transcript(pressure spans) · Switchboard · TaarBanner
              · HangupButton · Atmosphere(atmosphereFor) · SeanceKeen (the-keen) · HelpFooter
```

| File | Role |
|---|---|
| `apps/web/src/seance/route.ts` | Parse `/seance[/<sid>]` and `#t=`; strip the fragment |
| `apps/web/src/seance/token-store.ts` | Live token in `sessionStorage`, demo token in memory |
| `apps/web/src/seance/core/{seance-state,seance-step}.ts` | Pure reducer |
| `apps/web/src/seance/core/transcript.ts` | Pure merge, order, cap, re-redact |
| `apps/web/src/seance/core/hangup-gate.ts` | Pure 10 s gate shared with the keen card |
| `apps/web/src/seance/core/atmosphere.ts` | Pure stage → layers, under the motion limits |
| `apps/web/src/seance/core/{risk-band,pressure-spans,persist}.ts` | Band word, display-only spans, stage snapshot |
| `apps/web/src/seance/standby.ts` | Pure poll schedule over guardian keys |
| `apps/web/src/seance/useSeance.ts` | Wires client, cores, storage and the status route |
| `apps/web/src/seance/ui/{SeancePage,SeanceMeter,RiskPanel,Transcript,Switchboard,TaarBanner,HangupButton,Atmosphere,SeanceStates,SeanceMenu}.tsx` | Screens |
| `apps/web/src/locales/{en,hi,ta}.json` | `seance.*`, `stage.<n>.folklore` |
| `apps/worker/src/routes/seance.ts` | `GET /api/seance/status` |
| `packages/engine/src/switchboard/room-messages.ts`, `apps/worker/src/room/core.ts` | Snapshot `seance` field, presence to guardians (coordinated change) |
| Optional: `apps/web/src/seance/voicenote/*`, `apps/web/src/station/voicenote/*`, `apps/worker/src/room/voicenote.ts` | Requirement 11 |

## Components and Interfaces

```ts
// route.ts
export type SeanceRoute =
  | { kind: "call"; sessionId: string; token: string | null }   // token null → look in token-store
  | { kind: "standby" } | { kind: "invalid" };
export function parseSeanceRoute(pathname: string, hash: string): SeanceRoute;
// token-store.ts — key "keen.seance.<sessionId>", value { token, exp } parsed with zod
export function saveToken(s: Storage, sessionId: string, token: string, exp: number, demo: boolean): void;
export function loadToken(s: Storage, sessionId: string, now: number): string | null;
export function clearToken(s: Storage, sessionId: string): void;
```
`demo` tokens go to a module-level `Map` instead of `sessionStorage`. `exp` comes from the
snapshot's `seance.expiresAt`; until the first snapshot the token is held in memory only.

```ts
// core/seance-state.ts
export type Line = Readonly<{ id: string; t: number; seq: number; text: string }>;   // text already redacted
export type Jack = Readonly<{ gid: string; channel: "seance" | "telegram"; joined: boolean; self: boolean }>;
export type SeanceState = Readonly<{
  sessionId: string; mode: "live" | "demo" | null; nickname: string | null; selfGid: string | null;
  expiresAt: number | null; conn: "connecting" | "open" | "reconnecting"; failedConnects: number;
  downSince: number | null; lastUpdateAt: number | null;
  displayedStage: Stage; risk: number | null; explanation: readonly ExplanationKey[];
  lines: readonly Line[]; nextSeq: number; jacks: readonly Jack[];
  taar: Readonly<{ alertId: string; stage: 3 | 4 | 5 }> | null;
  hangup: HangupGate; end: null | "ended" | "replaced" | "expired" | "unpaired";
}>;
// core/seance-step.ts
export type SeanceEvent =
  | { kind: "server"; message: ServerMessage } | { kind: "conn"; state: "open" | "closed"; code?: number }
  | { kind: "status"; result: "live" | "ended" | "unauthorized" | "failed" }
  | { kind: "hangup_pressed" } | { kind: "banner_rendered"; alertId: string } | { kind: "tick" }
  | { kind: "restored"; snapshot: SeancePersist | null };
export type SeanceEffect =
  | { kind: "send"; message: ClientMessage } | { kind: "persist"; snapshot: SeancePersist }
  | { kind: "clear_token" } | { kind: "announce"; key: string; params?: Readonly<Record<string, string>> }
  | { kind: "check_status" } | { kind: "keen"; event: SeanceKeenEvent };
export function seanceStep(s: SeanceState, e: SeanceEvent, now: number, newId: () => string):
  Readonly<{ state: SeanceState; effects: readonly SeanceEffect[] }>;
```
Rules inside `seanceStep`:
- `utterance` and `snapshot.utterances` go through `mergeLines`; nothing else adds a line (P37).
- `displayedStage = max(displayedStage, verdict.stage, alert.stage)`; `restored` seeds it (P39).
  Stage changes emit `persist` and one `announce`.
- `alert` sets `taar` when its stage is above the current banner's; `ack` is emitted only on
  `banner_rendered` with the matching `alertId`, once per `alertId`.
- `verdict.keen` or an alert at stage 5 emits a `keen` effect that `useSeance` feeds to the-keen's
  `seanceKeenStep`; the card's Hang up now dispatches `hangup_pressed` here (one gate).
- `conn closed` with code 4003 sets `end = "unpaired"`; after 3 failed connects or 60 s down it
  emits `check_status` once per outage. `session_ended` and `status ended` set `end`, clear
  `lines`, and emit `clear_token`. Once `end` is set, every event except `restored` is ignored.

```ts
// core/transcript.ts
export const SEANCE_LINES_MAX = 200;
export function mergeLines(lines: readonly Line[], incoming: readonly Utterance[], seq: number):
  Readonly<{ lines: readonly Line[]; nextSeq: number }>;
// keeps the first copy of each id, text = redact(u.text), sorted by (t, seq), drops the oldest past 200
// core/hangup-gate.ts
export const HANGUP_COOLDOWN_MS = 10_000; export const HANGUP_ACK_WAIT_MS = 10_000;
export type HangupGate = Readonly<{ lastSentAt: number | null; ref: string | null;
  status: "idle" | "sent" | "seen" | "unconfirmed" }>;
export function pressHangup(g: HangupGate, now: number, open: boolean, id: string):
  Readonly<{ gate: HangupGate; send: boolean }>;
export function hangupAck(g: HangupGate, ref: string): HangupGate;
export function hangupTick(g: HangupGate, now: number): HangupGate;
```
`pressHangup` sends only when `open` and `lastSentAt` is null or at least 10,000 ms ago.
`lastSentAt` is part of `SeancePersist`, so a reload keeps the gate. The room's own per-guardian
10 s limit (switchboard 13.1) stays as the server-side backstop.

```ts
// core/atmosphere.ts
export type Atmosphere = Readonly<{
  grain: Layer | null; vignette: Layer | null; fog: Layer | null;
  ringJacks: Readonly<{ hz: number; cycles: number }> | null; pressureUnderline: boolean }>;
export type Layer = Readonly<{ opacity: number; loopS: number }>;
export const AMBIENT_LIMITS = { maxOpacity: 0.08, minLoopS: 20, maxLampHz: 0.5, maxFlashHz: 3 } as const;
export function atmosphereFor(stage: Stage, opts: Readonly<{ calm: boolean; reducedMotion: boolean }>): Atmosphere;
// core/risk-band.ts
export function riskBand(risk: number, w: Pick<Weights, "thresholds">): "low" | "raised" | "high";  // ENGINE_CONFIG weights
// core/pressure-spans.ts — display only; never feeds seanceStep
export function pressureSpans(u: Utterance, config: EngineConfig): readonly Readonly<{ start: number; end: number }>[];
// matchUtterance(u, config) → URGENCY_THREAT evidence → its index in u.text (one span per line)
```
Starting values (tests pin the limits, not the values): grain 0.04 on a 24 s loop; vignette 0.06
static; fog 0.07 on a 40 s drift; jack ring 0.5 Hz for 4 cycles. Layers are CSS on
`::before`/`::after` of the page frame, under `z-index` of the text plate, and use the tokens in
`index.css`. The fog and grain stop when the page is hidden.

```ts
// standby.ts
export const LIVE_POLL_MS = 20_000; export const MAX_STATIONS_PER_BROWSER = 3;
export function nextPolls(keys: readonly StoredGuardianKey[], last: Readonly<Record<string, number>>,
  now: number, visible: boolean): readonly string[];   // stationIds due now
```

```ts
// apps/worker/src/routes/seance.ts
// GET /api/seance/status, Authorization: Bearer <guardianToken>
// verifyToken → 401 on null; role must be guardian; LIMITS.seanceStatusPerIpHour (30)
// room(roomName(claims)).isLive(sessionId) → { ok: true, state: "live" | "ended" }
```
`isLive(sessionId)` is a new read-only RPC on `SessionRoom`; it answers `false` when the room holds
no session or a different one, and never wakes an alarm. It joins the list in switchboard 15.2 of
RPCs that answer without effect when no session exists.

Optional voice note (Requirement 11): the station reports its setting in a `station_flags`
message (`voicenoteAllowed`), which the room copies into `SeanceMetaSchema`. The séance records with the-keen's `createRecorder`
(`MAX_CLIP_MS` overridden to 10,000) and sends one binary frame `"KVN1" | id(16) | opus bytes`.
The room checks role, size ≤ 48 KB and the 30 s and 5-per-session counters (kept in room state as
numbers only), forwards the `ArrayBuffer` to the station socket, and returns. The station keeps it
in a `Map` with a 60 s timer and plays it through `playLine` as source `family`.

## Data Models

```ts
// packages/engine/src/switchboard/room-messages.ts — coordinated addition to the snapshot
export const SeanceMetaSchema = z.object({ nickname: z.string().min(1).max(24),
  mode: z.enum(["live", "demo"]), gid: GidSchema, expiresAt: z.int().nonnegative() }).strict();
// snapshot gains `seance: SeanceMetaSchema.optional()`; present only on guardian sockets
// packages/engine/src/switchboard/api.ts
export const SeanceStatusResponseSchema = z.object({ ok: z.literal(true), state: z.enum(["live", "ended"]) }).strict();
// apps/web/src/seance/core/persist.ts — sessionStorage "keen.seance.state.<sessionId>"
export const SeancePersistSchema = z.object({ sessionId: SessionIdSchema, displayedStage: StageSchema,
  hangupLastSentAt: z.int().nonnegative().nullable(), ackedAlertIds: z.array(IdSchema).max(10) }).strict();
```
Demo séances keep `SeancePersist` in memory too. Settings: the séance reads `keen.settings`
through the live-station store with defaults (`calm: false`, `sound: "full"`, language from
`navigator.language`) and writes only `lang`, `calm` and `sound`.

Locale keys (web set): `seance.standby.{title,choose}`, `seance.pair.{none,offer}`,
`seance.conn.reconnecting`, `seance.risk`, `seance.risk.band.{low,raised,high}`,
`seance.transcript.{heard,latest}`, `seance.jack.{you,telegram,seance,joined,waiting}`,
`seance.taar.text`, `seance.hangup.{action,sent,seen,unconfirmed,wait,offline}`,
`seance.ended.{title,deleted,replaced}`, `seance.expired`, `seance.unpaired`, `seance.privacy`,
`seance.menu.*`, `stage.<1..5>.folklore`; `seance.voicenote.*` only with Requirement 11.
English drafts: `seance.hangup.sent` "Sent. Keen is asking her to hang up." `seance.hangup.seen`
"Keen showed her your message." `seance.ended.deleted` "Keen has deleted what it heard on this
call." `seance.privacy` "Numbers are hidden. Everything here is deleted when the call ends."

## Correctness Properties

### Property P37: the séance shows only redacted text it received from the room
*For any* stream of server messages (utterances and snapshots with arbitrary text, including digit
runs in any script, UPI IDs, PAN and card numbers, duplicates, out-of-order `t`, invalid messages)
and any route fragment, every transcript line equals `redact(u.text)` for some received utterance
`u` with the same `id`, each `id` appears at most once, lines are ordered by `(t, seq)`, at most 200
are kept, and no line text is written by a `persist` effect or to any storage spy.
**Validates: Requirements 5.1, 5.3, 6.3, 3.6**

### Property P38: Hang up now sends at most one request per 10 seconds
*For any* sequence of presses (from the main button and the keen card), connection changes, acks,
ticks and reload points restoring `SeancePersist`, with non-decreasing times, any two
`hangup_request` sends are at least 10,000 ms apart, no send happens while the socket is not open,
and a press while open with no send in the previous 10,000 ms sends exactly one.
**Validates: Requirements 7.2, 7.3, 7.4, 8.1**

### Property P39: the séance meter never goes down
*For any* sequence of verdicts, snapshots, alerts, reconnects and reload points, the displayed
stages form a non-decreasing sequence and each equals the maximum stage seen so far in the session.
**Validates: Requirements 4.2, 3.5**

### Property P40: the atmosphere stays within the motion limits and grows with the stage
*For any* stage and options, `atmosphereFor` returns only layers with opacity ≤ 0.08 and loops
≥ 20 s and a ring at ≤ 0.5 Hz; with `calm` or `reducedMotion` it returns no layer and no ring; and
*for any* two stages a ≤ b with the same options, every layer present at a is present at b.
**Validates: Requirements 8.1, 8.2, 8.3**

### Property P41 (optional, Requirement 11): a voice note is played at most once and never kept
*For any* sequence of voice-note frames, reconnects, hibernation reloads and station speech events,
the room's storage writes and logs contain no frame bytes, the station plays each note id at most
once, and no note is held after it played or 60 s passed.
**Validates: Requirements 11.3, 11.4**

P37 to P40 are new catalogue entries (task 1.1). P41 is added only if task group 7 is approved (task 7.0).

## Error Handling

| Case | Behaviour |
|---|---|
| Fragment or path invalid | Expired state; no connection, no request |
| Socket closes (network) | Backoff reconnect; last state kept; "Reconnecting" with last update time |
| 3 failed connects or 60 s down | One status call: `ended` → ended state; 401 → expired; failure → keep retrying |
| Close 4003 | Unpaired state; stored token and key for that station removed |
| Status route over its limit (429) | Keep retrying the socket; no state change |
| Invalid server message | Dropped; counted in a debug counter, never logged with content |
| `sessionStorage` unavailable | Token and gate in memory; a reload then needs the link again |
| Audio locked at stage 5 | the-keen's `seance.sound.locked` note |

## Testing Strategy

- **Unit (Vitest + jsdom):** `parseSeanceRoute`, token store expiry and demo memory, `riskBand`
  against `weights.json`, `pressureSpans` on lexicon examples, `nextPolls`, status route with a fake
  room (`createApp(deps).request`), `isLive` in the room reducer.
- **Property (fast-check, ≥ 100 runs):** P37 on `seanceStep` + `mergeLines` with the redaction
  arbitraries from the engine tests (Devanagari, Tamil, spaced digits); P38 on `seanceStep` with
  generated presses, connection flaps and reloads; P39 with generated message histories; P40 on
  `atmosphereFor` over all stages and options.
- **Component (Testing Library):** meter labels and live region, transcript as text nodes (an
  `<img onerror>` string renders literally), jack text states, banner ack after render, Hang up now
  states, ended screens keep the help footer, calm mode removes layers.
- **E2E (Playwright + axe):** `tests/e2e/seance.spec.ts`: Replay demo session, demo link in a second
  tab, stages 0 → 5, taar banner, Hang up now reaches the station and shows seen, end of session
  shows the deleted state; axe at stages 0, 3, 4, 5 in night and calm modes; 360 px viewport;
  `prefers-reduced-motion` emulated.
- **Device check (owner):** Android Chrome on mobile data: background the tab for 2 minutes, return,
  confirm reconnect and that the meter did not drop; log in docs/KIRO_LOG.md.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **A status route for ended and expired states.** Rejected: guessing from close code 1006 (the
   same for a network drop and a 401).
2. **Lines are "heard on the call", not attributed.** Rejected: caller/user labels the station
   cannot know.
3. **Display-only lexicon spans for the stage-4 underline.** Rejected: evidence over the relay (D26).
4. **One hang-up gate for both buttons, persisted per tab.** Rejected: separate gates (two sends).
5. **Live tokens in `sessionStorage`, demo tokens in memory.** Rejected: fragment left in the
   address bar (visible in screenshots and history); `localStorage` (outlives the tab).
6. **No ambient drone.** Rejected: a drone before stage 5, which adds noise without a job.
7. **Voice note relayed, not WebRTC** (optional). Rejected: WebRTC (TURN costs and scope).
