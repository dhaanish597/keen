# Design: Guardian switchboard

## Overview

Two lifetimes, kept apart. **Pairing** lives in D1 and lasts until someone unpairs (D14): a
station row, its guardians and short-lived pairing codes. **A call** lives in one `SessionRoom`
Durable Object for at most 60 minutes and leaves nothing behind. The Worker routes join the two:
they read D1 and pass the guardian list into the room, so the room never queries D1.

All room logic is a pure reducer (`room/core.ts`) that returns effects; the Durable Object class
only loads state, runs the reducer, saves state and performs effects, so plain Vitest can test the
logic without `cloudflare:workers`. The class itself is also tested under
`@cloudflare/vitest-pool-workers` (D15).

Engine names used and not redefined: `redact`, `step` and its events, `VerdictSchema`,
`SignalType`, `LangSchema`, `SessionIdSchema` (scam-engine, redaction-privacy).

## Architecture

```
setup:  station ── POST /api/stations ──▶ D1 stations      family ── /pair#c= ── POST /api/pair ──▶ D1 guardians
        station ── POST /api/stations/me/pairing-codes      Telegram ── /start <code> ── webhook ──▶ D1 guardians
call:   station ── POST /api/sessions (credential) ──▶ routes read D1 guardians ──▶ room "st:<stationId>".init
        station ══ ws keen.v1 ══▶ /ws/sessions/:id ──▶ SessionRoom ──▶ séance sockets, Telegram sendMessage (2.5 s)
        séance (paired) ── GET /api/guardian/live ──▶ room.liveFor(gid) ──▶ Worker signs a guardian token
        alarm at expiresAt / end_session / replaced ──▶ deleteAll
```

| File | Role |
|---|---|
| `packages/engine/src/switchboard-api.ts` | Station, pairing, session and guardian-live request/response schemas |
| `packages/engine/src/room-messages.ts` | `RoomVerdictSchema`, `ClientMessageSchema`, `ServerMessageSchema` |
| `packages/engine/src/nickname.ts` | `parseNickname` (NFC, trim, character class, `redact` guard) |
| `packages/engine/locales/{en,hi,ta}.json` | `stage.<n>.plain`, `taar.*`, `api.error.*` (shared with web) |
| `apps/worker/src/auth/{hmac,ids,credentials,tokens,pairing-code}.ts` | Signing and verifying |
| `apps/worker/src/stations/{repo,service}.ts` | D1 repository (stations, guardians, codes) and pairing service |
| `apps/worker/src/routes/{stations,pair,guardian,sessions,ws,telegram}.ts` | Hono sub-apps |
| `apps/worker/src/room/{state,core,alerts,roles,storage,effects}.ts` | Pure room and its ports |
| `apps/worker/src/session-room.ts` | Thin Durable Object class |
| `apps/worker/src/telegram/{client,taar,update}.ts` | API client, pure renderer, update schema |
| `apps/worker/src/i18n/strings.ts` | `t(lang, key, params)` with English fallback |
| `apps/worker/migrations/0003_stations.sql` | D1 schema |
| `apps/web/src/switchboard/{client,cut-in-line,station-store,guardian-store}.ts` | Socket client, cut-in line, credential storage |
| `apps/web/src/pair/PairPage.tsx` | `/pair` page |
| `scripts/telegram-webhook.mjs`, `scripts/lib/telegram-webhook.mjs` | Webhook registration |

Limits reuse ai-signal-layer's `CounterStore` and `clientKey` with new `LIMITS` entries:
`stationsPerIpDay` 10, `codesPerStationDay` 10, `pairPerIpHour` 20, `sessionsPerIpDay` 20.

## Components and Interfaces

```ts
// auth/credentials.ts — prefixes keep one MAC from passing as another kind
// station credential: "v1.sk.<stationId16>.<mac>"   MAC over "keen-station|v1|<stationId>"
// guardian key:       "v1.gk.<stationId16>.<gid12>.<mac>"  MAC over "keen-guardian|v1|<stationId>|<gid>"
export function signStationCredential(stationId: string, key: string): Promise<string>;
export function verifyStationCredential(value: string, key: string): Promise<{ stationId: string } | null>;
export function signGuardianKey(stationId: string, gid: string, key: string): Promise<string>;
export function verifyGuardianKey(value: string, key: string): Promise<{ stationId: string; gid: string } | null>;

// auth/tokens.ts — "v2.<s|g>.<sid16>.<stationId16|demo>.<gid12|_>.<exp base36 s>.<mac>"
// MAC over "keen-token|v2|<sid>|<room>|<role>|<gid>|<exp>"
export type Role = "station" | "guardian";
export type TokenClaims = Readonly<{ sessionId: string; stationId: string | null; role: Role;
  gid: string | null; exp: number }>;
export function signToken(claims: TokenClaims, key: string): Promise<string>;
export function verifyToken(token: string, key: string, nowS: number): Promise<TokenClaims | null>;
export function roomName(claims: Pick<TokenClaims, "sessionId" | "stationId">): string;
// "st:<stationId>" for live sessions, "demo:<sessionId>" for demo sessions

// auth/pairing-code.ts — "S" + stationId(16) + nonce(10) + exp(7, base36) + mac(22) = 56 chars
export type PairingClaims = Readonly<{ stationId: string; nonce: string; exp: number }>;
export function issuePairingCode(claims: PairingClaims, key: string): Promise<string>;
export function readPairingCode(code: string, key: string, nowS: number): Promise<PairingClaims | null>;
// auth/hmac.ts: constantTimeEqual(actual, expected) = verify(K, HMAC(K, expected), actual)
```
A verified credential or guardian key is only half the check: the route also requires the D1
row, so deleting the row revokes it.

```ts
// stations/repo.ts (D1; tested on node:sqlite through ai-signal-layer's sqlite-d1 adapter)
export interface StationRepo {
  createStation(row: StationRow): Promise<void>;
  getStation(stationId: string): Promise<StationRow | null>;
  listGuardians(stationId: string): Promise<readonly GuardianRow[]>;
  insertCode(nonce: string, stationId: string, expiresAt: number): Promise<void>;
  redeem(input: RedeemInput): Promise<RedeemResult>;   // one batch, see below
  deleteGuardian(stationId: string, gid: string): Promise<GuardianRow | null>;
  deleteChat(chatId: number): Promise<readonly GuardianRow[]>;
  findGuardian(gid: string): Promise<GuardianRow | null>;
  deleteStation(stationId: string): Promise<readonly GuardianRow[]>;
  deleteExpiredCodes(now: number): Promise<number>;
}
export type RedeemInput = Readonly<{ nonce: string; stationId: string; now: number;
  guardian: Omit<GuardianRow, "stationId" | "createdAt">; maxGuardians: 5 }>;
export type RedeemResult = "paired" | "already_paired" | "used" | "expired" | "full";
```
`redeem` runs one `db.batch` (a D1 transaction): an `INSERT INTO guardians … SELECT … WHERE` the
code row is unused and unexpired, the station has fewer than 5 guardians and the chat is not yet
paired; then `UPDATE pairing_codes SET used_at = ?now WHERE nonce = ? AND used_at IS NULL AND
EXISTS (SELECT 1 FROM guardians WHERE id = ?gid)`. A follow-up read classifies the result. A full station or an already-paired chat
leaves the code unused.

```ts
// stations/service.ts — the only place routes combine D1 and rooms
export function pairGuardian(deps: Deps, code: string, guardian: NewGuardian): Promise<PairOutcome>;
export function unpair(deps: Deps, target: UnpairTarget): Promise<void>;   // D1 delete, then room.removeGuardian
```

```ts
// room/state.ts
export type RoomGuardian = Readonly<{
  gid: string; kind: "telegram" | "seance" | "demo"; chatId: number | null; lang: Lang;
  lastAlertAt: number | null; lastAlertStage: number; lastAlertId: string | null;
  lastConfirmed: boolean; resentStage: number; pendingStage: number; lastHangupAt: number | null;
}>;
export type RoomState = Readonly<{
  meta: Readonly<{ sessionId: string; stationId: string | null; nickname: string; mode: "live" | "demo";
    lang: Lang; origin: string; createdAt: number; expiresAt: number }>;
  guardians: readonly RoomGuardian[]; verdict: RoomVerdict | null;
  highestCrossedStage: number; notified: boolean;
}> | null;                                     // null = no session

// room/core.ts
export type RoomEvent =
  | { kind: "init"; meta: NonNullable<RoomState>["meta"]; guardians: readonly GuardianSeed[] }
  | { kind: "add_guardian"; guardian: GuardianSeed } | { kind: "remove_guardian"; gid: string }
  | { kind: "connect"; socket: SocketRef } | { kind: "disconnect"; socket: SocketRef }
  | { kind: "message"; socket: SocketRef; message: ClientMessage }
  | { kind: "telegram_hangup"; gid: string; chatId: number }
  | { kind: "telegram_result"; gid: string; alertId: string; ok: boolean }
  | { kind: "live_for"; gid: string } | { kind: "alarm" };
export type Effect =
  | { kind: "send"; to: "station" | "guardians" | { gid: string } | { socket: string }; message: ServerMessage }
  | { kind: "close"; to: "all" | { gid: string } | { socket: string }; code: number }
  | { kind: "telegram_taar"; gid: string; chatId: number; alertId: string; stage: number; lang: Lang }
  | { kind: "set_alarm"; at: number } | { kind: "delete_all" };
export function roomStep(state: RoomState, event: RoomEvent, now: number, newId: () => string): StepOut;
```
`init` on a room that holds a session first runs the end path with reason `replaced` and then
starts the new session, all in one step. `remove_guardian` drops the guardian, closes its sockets
with 4003 and emits station `presence` `unpaired`; no later effect names that `gid` (P28).
`live_for` answers `{ sessionId, expiresAt }` only for a guardian in the room.

Alert gate (`room/alerts.ts`, pure, unchanged in substance): `onCrossing` sends when
`lastAlertAt` is null or 60,000 ms old and otherwise raises `pendingStage`; `onWindowEnd` (from
the alarm) sends once more for a higher pending stage or one unconfirmed resend per stage;
guardians with no reachable channel are skipped; a séance connect or an `add_guardian` after a
crossing runs `onCrossing` for that guardian alone. A send consumes the window whether or not
Telegram succeeds, so nothing retries in a loop. `guardian_notified` fires on the first
`telegram_result` with `ok: true` or the first matching séance `ack` for an alert.

```ts
// session-room.ts — RPC from routes, hibernation handlers, alarm
export class SessionRoom extends DurableObject<Env> {
  init(input: InitInput): Promise<InitReply>;
  addGuardian(g: GuardianSeed): Promise<void>;  removeGuardian(gid: string): Promise<void>;
  liveFor(gid: string): Promise<{ sessionId: string; expiresAt: number } | null>;
  telegramHangup(input: { gid: string; chatId: number }): Promise<HangupReply>;
  fetch(request: Request): Promise<Response>;  // WebSocket upgrade only
  webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void>;
  webSocketClose(ws: WebSocket, code: number): Promise<void>;
  alarm(): Promise<void>;
}
```
Each handler does `load → roomStep → save → runEffects` with no `await` between load and save.
Socket effects run first; `telegram_taar` effects run after, in parallel, each with
`AbortSignal.timeout(2500)`, and results re-enter as `telegram_result`. A
`WebSocketRequestResponsePair("ping", "pong")` keeps idle sockets from waking the object.

```ts
// telegram/taar.ts — pure; its input has no free text except the validated nickname
export function renderTaar(input: Readonly<{ nickname: string; stage: 3 | 4 | 5; lang: Lang;
  seanceUrl: string; callbackData: string }>): Readonly<{ text: string; reply_markup: InlineKeyboard }>;
// telegram/update.ts
export type UpdateAction =
  | { kind: "start"; code: string | null; chatId: number; lang: Lang }
  | { kind: "stop"; chatId: number; lang: Lang }
  | { kind: "hangup"; callbackId: string; sessionId: string; gid: string; chatId: number; lang: Lang }
  | { kind: "ignore" };
export function classifyUpdate(update: TelegramUpdate): UpdateAction;
```
Callback data is `"H" + sessionId + gid` (29 bytes). The webhook answers with a method in the
response body (`sendMessage` or `answerCallbackQuery`), so replies cost no subrequest.

```ts
// apps/web/src/switchboard/cut-in-line.ts
export const NOTIFY_WAIT_MS = 3_000;
export function chooseCutInLine(notified: boolean): "cutin.alerted" | "cutin.listening";
export function waitForNotified(client: SwitchboardClient, ms: number, anyReachable: boolean): Promise<boolean>;
// apps/web/src/switchboard/station-store.ts — localStorage "keen.station" (parsed with zod)
// apps/web/src/switchboard/guardian-store.ts — localStorage "keen.guardian.<stationId>"
```

## Data Models

```ts
// packages/engine/src/switchboard-api.ts (abridged)
export const NicknameSchema = z.string().transform(parseNickname).pipe(z.string().min(1).max(24));
export const StationCreateRequestSchema = z.object({ nickname: NicknameSchema, lang: LangSchema }).strict();
export const SessionCreateRequestSchema = z.object({ mode: z.enum(["live", "demo"]), lang: LangSchema }).strict();
export const SessionCreateResponseSchema = z.discriminatedUnion("mode", [
  z.object({ ok: z.literal(true), mode: z.literal("live"), sessionId: SessionIdSchema, expiresAt: z.int(),
    stationToken: z.string(), guardians: z.array(GuardianSummarySchema).max(5) }),
  z.object({ ok: z.literal(true), mode: z.literal("demo"), sessionId: SessionIdSchema, expiresAt: z.int(),
    stationToken: z.string(), demoGuardianUrl: z.url() }) ]);
export const PairRequestSchema = z.object({ code: PairingCodeSchema, lang: LangSchema }).strict();
export const GuardianLiveResponseSchema = z.union([ z.object({ ok: z.literal(true), live: z.literal(false) }),
  z.object({ ok: z.literal(true), live: z.literal(true), sessionId: SessionIdSchema,
    guardianToken: z.string(), expiresAt: z.int() }) ]);

// packages/engine/src/room-messages.ts
export const RoomVerdictSchema = VerdictSchema.pick({ stage: true, risk: true, cutIn: true, keen: true,
  explanation: true }).extend({ signalTypes: z.array(SignalType).max(11) });
export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("utterance"), id: Id, t: z.number().nonnegative(), text: z.string().max(500) }),
  z.object({ type: z.literal("verdict"), id: Id, verdict: RoomVerdictSchema }),
  z.object({ type: z.literal("alert"), id: Id, event: z.enum(["taar", "keen"]), stage: Stage.min(3) }),
  z.object({ type: z.literal("hangup_request"), id: Id }),
  z.object({ type: z.literal("ack"), id: Id, ref: Id }),
  z.object({ type: z.literal("end_session"), id: Id }) ]);
// ServerMessageSchema: utterance, verdict (+ at), alert { alertId, stage, labelKey },
// presence { gid, channel: "seance" | "telegram", state: "joined" | "left" | "paired" | "unpaired" },
// guardian_notified { alertId, via, at }, hangup_request { id }, ack { ref },
// snapshot { verdict, utterances ≤ 50 (guardians), guardians (station) },
// session_ended { reason: "station" | "replaced" | "expired" }, error { code }
```

```sql
-- apps/worker/migrations/0003_stations.sql
CREATE TABLE stations (
  id TEXT PRIMARY KEY, nickname TEXT NOT NULL, lang TEXT NOT NULL CHECK (lang IN ('en','hi','ta')),
  created_at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE guardians (
  id TEXT PRIMARY KEY, station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('telegram','seance')), chat_id INTEGER,
  lang TEXT NOT NULL CHECK (lang IN ('en','hi','ta')), created_at INTEGER NOT NULL,
  CHECK ((channel = 'telegram') = (chat_id IS NOT NULL)), UNIQUE (station_id, chat_id)) WITHOUT ROWID;
CREATE INDEX guardians_station ON guardians (station_id);
CREATE INDEX guardians_chat ON guardians (chat_id);
CREATE TABLE pairing_codes (
  nonce TEXT PRIMARY KEY, station_id TEXT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL, used_at INTEGER) WITHOUT ROWID;
CREATE INDEX pairing_codes_expires ON pairing_codes (expires_at);
```
Deletes are explicit statements in one batch; the foreign keys are a backstop. Room storage keys:
`room` (`RoomState`) and `transcript` (≤ 50 redacted utterances), both removed by `deleteAll`.

## Correctness Properties

### Property P17: one alert per guardian per 60 seconds
*For any* session history of crossings, reconnects, hibernation reloads, guardian adds and
removes, Telegram results and alarms, consecutive alerts to one guardian are at least 60,000 ms
apart; and *for any* burst of N ≥ 1 crossings inside [τ, τ + 60 s) with no alert to that guardian
in the 60 s before τ, exactly one alert to that guardian falls inside [τ, τ + 60 s).
**Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5**

### Property P18: no token validates after session end or expiry
*For any* claims, key and time, `verifyToken` returns null when `now ≥ exp`; *for any* room history
ending in `end_session`, a replacing `init` or `alarm`, every later `connect`, `telegram_hangup` or
message for the old `sessionId` is rejected, whatever token it carries.
**Validates: Requirements 2.2, 2.4, 7.2, 15.1, 15.2**

### Property P25: wrong webhook secrets are rejected
*For any* header value other than the exact secret (missing, empty, prefix, extension, one changed
character, other case, same length), the webhook answers 401 and calls neither D1 nor a room.
**Validates: Requirements 12.1**

### Property P26: a pairing code works at most once
*For any* interleaving of redemptions of the same and other codes, through Telegram and `/api/pair`,
with deletes and expiries, each nonce adds at most one guardian row, and no station ever has more
than 5 guardians.
**Validates: Requirements 3.4, 3.5, 4.2**

### Property P27: the taar carries no caller text
*For any* room history whose utterances contain a random marker string, no `alert` message and no
Telegram request body contains the marker, and every Telegram body equals `renderTaar` of its
nickname, stage, language and links.
**Validates: Requirements 11.1, 11.2**

### Property P28: an unpaired guardian never receives a taar
*For any* history of pairings, unpairings (station, séance, `/stop`, station delete), sessions and
crossings, no `send` or `telegram_taar` effect and no `live_for` answer targets a `gid` after
its row was deleted, and no later session loads it.
**Validates: Requirements 6.1, 6.2, 6.3, 6.4**

P25 to P28 extend the catalogue in `.kiro/steering/pbt-honesty.md` (P28 added by task 1.1).

## Error Handling

| Case | Behaviour |
|---|---|
| Bad JSON, schema failure, wrong content type | 400 / 415 `{ ok: false, error }` calm sentence |
| Credential, key or token invalid, or row gone | 401 "This link or device is no longer paired." |
| Over a limit | 429 calm sentence; the station keeps listening locally |
| WS: bad `Origin` / bad token / ended | 403 / 401 / 410, no upgrade |
| Invalid socket message | `error` reply; 10 invalid or 120/min → close 1008 |
| Telegram send fails or times out | log `{ method, status }`; no `guardian_notified`; trailing alert at window end |
| D1 unavailable on session create | live session starts with no guardians; station shows family unreachable |
| `deleteAll` throws | log `room_delete_failed`; alarm re-armed for 60 s later |

## Testing Strategy

- **Unit:** credentials, tokens and codes (round trip, tamper, expiry, cross-kind), nickname
  parsing, `classifyUpdate`, `renderTaar` per language with fallback, cut-in line choice.
- **Property (fast-check, ≥ 100 runs):** P17, P18 and P28 on `roomStep` with generated histories;
  P26 on `StationRepo.redeem` over `node:sqlite` with generated interleavings; P25 on the webhook
  route; P27 on `roomStep` plus `renderTaar`.
- **Integration:** routes through `createApp(deps).request` with the sqlite D1 adapter and a fake
  room running `roomStep` in memory.
- **Durable Object:** `@cloudflare/vitest-pool-workers` 0.23.0 (peer `vitest ^4.1.0`, so it runs on
  the pinned 4.1.12) in `apps/worker/test/do/`, with its own `vitest.config.ts`: hibernation
  accept, alarm deletes all storage, replaced session closes sockets.
- **E2E (Playwright + axe):** demo guardian in a second tab; `/pair` page with a fake code.
- **Manual live check:** pair a real chat on production, receive a taar, press both buttons,
  `/stop`; log the outcome without chat IDs in docs/KIRO_LOG.md.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **Pairing in D1, calls in the room (D14).** Rejected: chat IDs only in the room (pair mid-call).
2. **One room per station.** Live lookups and callbacks find the call by `stationId`. Rejected: a
   D1 column for the live session ID (stores call times).
3. **Polling for séance-only guardians.** Rejected: hibernated standby sockets (reconnect and
   lifetime handling across sessions for one optional channel); Web Push (D12).
4. **Room gets guardians from routes.** Rejected: D1 queries inside the room (I/O in the reducer path).
5. **Station credential without expiry, revoked by deleting the row.** Rejected: expiring
   credentials, which would silently unpair a parent's station.
6. **`RoomVerdictSchema` without evidence.** Rejected: the full `Verdict` (evidence twice, 4 KB cap).
7. Kept from the first draft: tokens in `Sec-WebSocket-Protocol` and fragments, trailing alert at
   the window end, demo links only in demo sessions, constant-time compare via HMAC verify.
