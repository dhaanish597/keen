# Design: Guardian switchboard

## Overview

One `SessionRoom` Durable Object per call relays redacted utterances, verdicts and alerts
between one station and up to five guardians, and sends the taar over Telegram. All room logic
is a pure reducer (`room/core.ts`) that returns effects; the Durable Object class only loads
state, runs the reducer, saves state and performs effects. This keeps the logic testable in
plain Vitest, which cannot import `cloudflare:workers`.

Engine names used and not redefined: `redact`, `step` and its events `cut_in`, `taar`, `keen`
(scam-engine), `SignalType`.

## Architecture

```
station tab ──ws (keen.v1)──▶ /ws/sessions/:id ─┐                 ┌─▶ séance tab(s) / demo tab
             POST /api/sessions                 ▼                 │
                                     SessionRoom (DO, hibernation) ┼─▶ Telegram sendMessage
Telegram ──POST /api/telegram/webhook──▶ RPC pair / telegramHangup │   (2.5 s timeout)
                                     alarm at expiresAt → deleteAll
```

| File | Role |
|---|---|
| `packages/engine/src/session-api.ts` | `SessionCreateRequestSchema`, `SessionCreateResponseSchema`, `PairingCodeResponseSchema` |
| `packages/engine/src/room-messages.ts` | `ClientMessageSchema`, `ServerMessageSchema` |
| `packages/engine/locales/{en,hi,ta}.json` | `taar.*` keys (and `stage.<n>.plain` if the station spec puts them here) |
| `apps/worker/src/auth/hmac.ts` | key import, `hmacSign`, `hmacVerify`, `constantTimeEqual` |
| `apps/worker/src/auth/tokens.ts` | `signToken`, `verifyToken` |
| `apps/worker/src/auth/pairing-code.ts` | `issuePairingCode`, `readPairingCode` |
| `apps/worker/src/auth/ids.ts` | `randomId(length)` from `crypto.getRandomValues` |
| `apps/worker/src/routes/{sessions,ws,telegram}.ts` | Hono sub-apps mounted by `app.ts` |
| `apps/worker/src/room/{state,core,alerts,roles}.ts` | Pure state, reducer, alert gate, role table |
| `apps/worker/src/room/{storage,effects}.ts` | Storage mapping and effect runner (ports injected) |
| `apps/worker/src/session-room.ts` | Thin Durable Object class |
| `apps/worker/src/telegram/{client,taar,update}.ts` | API client (injected `fetch`), pure taar renderer, update schema |
| `apps/worker/src/i18n/strings.ts` | `t(lang, key, params)` over the engine locale files, English fallback |
| `apps/web/src/switchboard/{client,cut-in-line}.ts` | Socket client with reconnect; cut-in line choice |
| `scripts/telegram-webhook.mjs`, `scripts/lib/telegram-webhook.mjs` | Webhook registration |

Session creation uses the `CounterStore` and `clientKey` from the ai-signal-layer spec
(`apps/worker/src/limits/`), with `LIMITS.sessionsPerIpDay = { limit: 20, windowMs: 86_400_000 }`.

## Components and Interfaces

```ts
// auth/tokens.ts — token: v1.<s|g>.<sid16>.<gid8|_>.<exp base36 seconds>.<mac base64url>
// MAC = HMAC-SHA256(LINK_HMAC_KEY, "keen-token|v1|<sid>|<role>|<gid>|<exp>")
export type Role = "station" | "guardian";
export type TokenClaims = Readonly<{ sessionId: string; role: Role; gid: string | null; exp: number }>;
export function signToken(claims: TokenClaims, key: string): Promise<string>;
export function verifyToken(token: string, key: string, nowS: number): Promise<TokenClaims | null>;

// auth/pairing-code.ts — "P" + sid(16) + nonce(6) + exp(7, base36) + mac(22): 52 chars
// MAC = first 16 bytes of HMAC-SHA256(key, "keen-pair|v1|<sid>|<nonce>|<exp>")
export type PairingClaims = Readonly<{ sessionId: string; nonce: string; exp: number }>;
export function issuePairingCode(claims: PairingClaims, key: string): Promise<string>;
export function readPairingCode(code: string, key: string, nowS: number): Promise<PairingClaims | null>;

// auth/hmac.ts — compare by HMAC-ing both sides: verify(K, HMAC(K, expected), actual)
export function constantTimeEqual(actual: string, expected: string): Promise<boolean>;
```
`LINK_HMAC_KEY` signs tokens, pairing codes and client keys; each use has its own message
prefix (`keen-token`, `keen-pair`, `rate-ip`), so one MAC can never pass as another.

```ts
// room/state.ts
export type GuardianState = Readonly<{
  gid: string; kind: "link" | "demo" | "telegram"; chatId: number | null; lang: Lang;
  lastAlertAt: number | null; lastAlertStage: number; lastAlertId: string | null;
  lastConfirmed: boolean; resentStage: number; pendingStage: number; lastHangupAt: number | null;
}>;
export type RoomState = Readonly<{
  meta: Readonly<{ sessionId: string; mode: "live" | "demo"; lang: Lang; origin: string;
    createdAt: number; expiresAt: number }>;
  guardians: readonly GuardianState[]; usedNonces: readonly string[]; issuedCodes: number;
  verdict: RoomVerdict | null; highestCrossedStage: number;   // 0 until the first crossing
  notified: boolean;
}> | null;                                     // null = no session (never created, or deleted)

// room/core.ts
export type SocketRef = Readonly<{ id: string; role: Role; gid: string | null }>;
export type RoomEvent =
  | { kind: "init"; meta: NonNullable<RoomState>["meta"]; guardians: readonly GuardianState[] }
  | { kind: "connect"; socket: SocketRef } | { kind: "disconnect"; socket: SocketRef }
  | { kind: "message"; socket: SocketRef; message: ClientMessage }
  | { kind: "pair"; chatId: number; nonce: string; lang: Lang; gid: string }
  | { kind: "telegram_hangup"; gid: string; chatId: number }
  | { kind: "telegram_result"; gid: string; alertId: string; ok: boolean }
  | { kind: "issue_code" } | { kind: "alarm" };
export type Effect =
  | { kind: "send"; to: "station" | "guardians" | { gid: string } | { socket: string }; message: ServerMessage }
  | { kind: "close"; to: "all" | { socket: string }; code: number }
  | { kind: "telegram_taar"; gid: string; chatId: number; alertId: string; stage: number; lang: Lang }
  | { kind: "set_alarm"; at: number } | { kind: "delete_all" };
export type StepOut = Readonly<{ state: RoomState; effects: readonly Effect[]; reply?: RpcReply }>;
export function roomStep(state: RoomState, event: RoomEvent, now: number, newId: () => string): StepOut;

// room/alerts.ts (pure)
export const ALERT_WINDOW_MS = 60_000;
export function onCrossing(g: GuardianState, stage: number, now: number, alertId: string):
  Readonly<{ guardian: GuardianState; send: boolean }>;
export function onWindowEnd(g: GuardianState, now: number, alertId: string):
  Readonly<{ guardian: GuardianState; send: boolean }>;
export function nextAlarm(state: NonNullable<RoomState>): number;   // min(expiresAt, earliest window end with work)
```

Alert gate per guardian. `onCrossing` sends when `lastAlertAt` is null or `now - lastAlertAt ≥
60 000`; it sets `lastAlertAt = now`, `lastAlertStage = stage`, `lastConfirmed = false`.
Otherwise it raises `pendingStage` to the maximum. `onWindowEnd` (run by the alarm) sends once
with `max(pendingStage, lastAlertStage)` when `pendingStage > lastAlertStage`, or when
`lastConfirmed` is false and `resentStage < lastAlertStage` (one resend per stage), then resets
`pendingStage`. Guardians with no channel are skipped. A séance `connect` after a crossing runs
`onCrossing` for that guardian alone with the session's highest crossed stage, so a guardian who
joins late gets the alert, acks it, and the station can truthfully say family was alerted. A send consumes the window whether or not
Telegram succeeds, so the room never retries in a loop.

`guardian_notified` is emitted by `roomStep` on `telegram_result` with `ok: true`, or on a
guardian `ack` whose `ref` equals that guardian's `lastAlertId`, and only the first time
`lastConfirmed` turns true for that alert. `state.notified` records that the station was told.

```ts
// session-room.ts (Durable Object)
export class SessionRoom extends DurableObject<Env> {
  init(input: InitInput): Promise<InitReply>;                         // RPC from POST /api/sessions
  pair(input: { nonce: string; chatId: number; lang: Lang }): Promise<PairReply>;
  telegramHangup(input: { gid: string; chatId: number }): Promise<HangupReply>;
  issuePairingNonce(): Promise<{ nonce: string } | { error: "limit" | "ended" }>;
  fetch(request: Request): Promise<Response>;                         // WebSocket upgrade only
  webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void>;
  webSocketClose(ws: WebSocket, code: number): Promise<void>;
  alarm(): Promise<void>;
}
```
Each handler does `load → roomStep → save → runEffects`, with no `await` between load and save,
so the input gate keeps them atomic. Socket effects run first; `telegram_taar` effects run after,
in parallel, each with `AbortSignal.timeout(2500)`, and their results re-enter as
`telegram_result` events. Sockets are accepted with `ctx.acceptWebSocket(ws, [role, gid])`; the
attachment holds `{ id, role, gid, msgCount, windowStart, invalid }`. A
`WebSocketRequestResponsePair("ping", "pong")` auto-response keeps idle sockets from waking the
object. `delete_all` runs `deleteAlarm()` then `deleteAll()`.

```ts
// telegram/taar.ts (pure: no text input exists, so caller text cannot reach it)
export function renderTaar(input: Readonly<{ stage: number; lang: Lang; seanceUrl: string;
  callbackData: string }>): Readonly<{ text: string; reply_markup: InlineKeyboard }>;
// telegram/client.ts
export function createTelegramClient(deps: Readonly<{ fetch: typeof fetch; botToken: string }>): {
  sendMessage(body: SendMessageBody, signal: AbortSignal): Promise<{ ok: boolean }>;
};
// telegram/update.ts
export type UpdateAction =
  | { kind: "start"; code: string | null; chatId: number; lang: Lang }
  | { kind: "hangup"; callbackId: string; sessionId: string; gid: string; chatId: number; lang: Lang }
  | { kind: "ignore" };
export function classifyUpdate(update: TelegramUpdate): UpdateAction;
```
The webhook answers pairing and callbacks with a method in the response body (`sendMessage` or
`answerCallbackQuery`), which Telegram executes, so these need no extra subrequest. Callback data
is `"H" + sessionId + gid` (25 bytes); the room checks that `chatId` matches the stored chat.

```ts
// apps/web/src/switchboard/cut-in-line.ts
export const NOTIFY_WAIT_MS = 3_000;
export function chooseCutInLine(notified: boolean): "cutin.alerted" | "cutin.listening";
export function waitForNotified(client: SwitchboardClient, ms: number): Promise<boolean>;
```

## Data Models

```ts
// packages/engine/src/session-api.ts
export const SessionCreateRequestSchema = z.object({ lang: LangSchema, mode: z.enum(["live", "demo"]) });
export const SessionCreateResponseSchema = z.object({ ok: z.literal(true),
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{16}$/), expiresAt: z.int(), stationToken: z.string(),
  guardianUrl: z.url(), demoGuardianUrl: z.url().nullable(),
  pairingCode: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), telegramUrl: z.url() });
// packages/engine/src/room-messages.ts
const Id = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
const Stage = z.int().min(0).max(5);
export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("utterance"), id: Id, t: z.number().nonnegative(), text: z.string().max(500) }),
  z.object({ type: z.literal("verdict"), id: Id, stage: Stage, risk: z.int().min(0).max(100),
    signals: z.array(SignalType).max(11), explanationKey: z.string().max(64) }),
  z.object({ type: z.literal("alert"), id: Id, event: z.enum(["taar", "keen"]), stage: Stage.min(1) }),
  z.object({ type: z.literal("hangup_request"), id: Id }),
  z.object({ type: z.literal("ack"), id: Id, ref: Id }),
  z.object({ type: z.literal("end_session"), id: Id }),
]);
export const ServerMessageSchema = z.discriminatedUnion("type", [
  /* utterance, verdict (as above, plus at) */
  z.object({ type: z.literal("alert"), alertId: Id, stage: Stage, labelKey: z.string() }),
  z.object({ type: z.literal("presence"), gid: Id, channel: z.enum(["seance", "telegram"]),
    state: z.enum(["joined", "left", "paired"]) }),
  z.object({ type: z.literal("guardian_notified"), alertId: Id, via: z.enum(["telegram", "seance"]), at: z.int() }),
  z.object({ type: z.literal("hangup_request"), id: Id }),
  z.object({ type: z.literal("ack"), ref: Id }),
  z.object({ type: z.literal("snapshot"), /* verdict, utterances ≤ 50 (guardians), guardians (station) */ }),
  z.object({ type: z.literal("session_ended"), reason: z.enum(["station", "expired"]) }),
  z.object({ type: z.literal("error"), code: z.enum(["invalid", "not_allowed", "too_large"]) }),
]);
// apps/worker/src/telegram/update.ts — unknown fields are stripped
export const TelegramUpdateSchema = z.object({ update_id: z.int(),
  message: z.object({ chat: z.object({ id: z.int() }), text: z.string().max(4096).optional(),
    from: z.object({ language_code: z.string().max(16).optional() }).optional() }).optional(),
  callback_query: z.object({ id: z.string().max(64), data: z.string().max(64).optional(),
    from: z.object({ id: z.int(), language_code: z.string().max(16).optional() }),
    message: z.object({ chat: z.object({ id: z.int() }) }).optional() }).optional() });
```
Room storage keys: `room` (`RoomState` without the transcript) and `transcript` (≤ 50 redacted
utterances). Nothing is written to D1 except `rate_limits`.

## Correctness Properties

### Property P17: one alert per guardian per 60 seconds
*For any* sequence of crossings, reconnects, hibernation reloads, Telegram results and alarms,
for each guardian the times of consecutive alerts differ by at least 60,000 ms; and *for any*
burst of N ≥ 1 crossings inside [τ₁, τ₁ + 60 s) with no alert to that guardian in the 60 s before
τ₁, exactly one alert to that guardian falls inside [τ₁, τ₁ + 60 s).
**Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.6**

### Property P18: no token validates after session end or expiry
*For any* claims, signing key and time, `verifyToken` returns null when `now ≥ exp`, and *for any*
room history ending in `end_session` or `alarm`, every later `connect`, `pair`,
`telegram_hangup` or `issue_code` event is rejected, whatever token it carries.
**Validates: Requirements 2.2, 2.3, 11.2**

### Property P25: wrong webhook secrets are rejected
*For any* header value other than the exact secret (missing, empty, prefix, extension, one
changed character, other case, same length), the webhook answers 401 and calls no room.
**Validates: Requirements 8.1**

### Property P26: a pairing code pairs at most once
*For any* sequence of `pair` events, repeated codes, other codes, connects and alarms, each nonce
adds at most one guardian and the room never holds more than 5 guardians.
**Validates: Requirements 7.2, 7.3, 7.6**

### Property P27: the taar carries no caller text
*For any* room history whose utterances contain a random marker string, no `alert` server
message and no Telegram request body contains the marker, and every Telegram body equals
`renderTaar` of its stage, language and links.
**Validates: Requirements 6.1, 6.2**

P25 to P27 are new catalogue entries; `.kiro/steering/pbt-honesty.md` gains them in task 1.1.

## Error Handling

| Case | Behaviour |
|---|---|
| Bad JSON, schema failure, wrong content type | 400 / 415 `{ ok: false, error }` |
| 20 sessions/day per client key | 429 "Keen has opened many sessions from here today. Please try again tomorrow." |
| WS: no or bad `Origin` / bad token / ended | 403 / 401 / 410, no upgrade |
| Invalid socket message | `error` reply; 10 invalid or 120/min → close 1008 |
| Telegram send fails or times out | log `{ method, status }`; no `guardian_notified`; trailing alert at window end |
| Webhook secret wrong | 401; nothing logged except `webhook_rejected` |
| Webhook for ended room | reply `taar.telegram.expired`, 200 |
| `deleteAll` throws | log `room_delete_failed`; the alarm is re-armed for 60 s later |
Logs never contain tokens, codes, chat IDs, utterance text, update bodies or the bot token.

## Testing Strategy

- **Unit:** tokens and pairing codes (round trip, tamper, expiry), `constantTimeEqual`,
  `classifyUpdate`, `renderTaar` per language with English fallback, role table, cut-in line
  choice, Telegram client with fake `fetch`.
- **Property (fast-check, ≥ 100 runs):** P17 and P26 on `roomStep` with generated event streams
  and times; P18 on `verifyToken` and `roomStep`; P25 on the webhook route; P27 on `roomStep`
  plus `renderTaar`.
- **Integration:** routes through `createApp(deps).request` with a fake `SESSION_ROOM` that runs
  `roomStep` over in-memory storage (`apps/worker/test/support/fake-room.ts`).
- **E2E (Playwright + axe):** `tests/e2e/demo-guardian.spec.ts` against `pnpm dev`: station and
  demo guardian in two tabs of one context, verdict arrives, alert acked, station shows
  `station.family.alerted`, Hang up now reaches the station, end session closes both.
- **Manual live check:** pair a real Telegram chat on the deployed Worker, receive a taar,
  press both buttons; record the outcome (no chat ID) in docs/KIRO_LOG.md.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **Token in `Sec-WebSocket-Protocol`, not `?token=`.** Workers Logs record request URLs, and
   safety rule 5 bans tokens in logs. Rejected: query parameter.
2. **Guardian token in the URL fragment.** Rejected: query string (sent to the server and logged).
3. **Pairing lasts one session.** Chat IDs live only in the room (safety rule 7). Rejected:
   persistent pairing in D1. Cost: a guardian must pair during the session.
4. **Trailing alert at the window end.** Rejected: letting the keen bypass the 60 s rule
   (breaks the rule); dropping later crossings (stage 5 never reaches Telegram).
5. **Pure room reducer, thin Durable Object.** Rejected: logic inside the class (untestable
   under plain Vitest).
6. **Demo guardian links only in `demo` sessions.** Rejected: a demo link on live sessions,
   which would let the station claim family was alerted when only the user's own tab acked.
7. **No station name in the taar.** Rejected: "KEEN STATION AMMA" (rule 7 allows only stage,
   label and link).
8. **Constant-time compare via HMAC verify.** Rejected: `===`; Workers-only `timingSafeEqual`
   (not in Node, so not testable in plain Vitest).
