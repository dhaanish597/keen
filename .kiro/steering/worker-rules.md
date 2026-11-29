---
inclusion: fileMatch
fileMatchPattern: ["apps/worker/**"]
---

# Worker rules

Current bindings and settings:
#[[file:apps/worker/wrangler.jsonc]]

## Routes and responses
- Hono routes live in `src/app.ts` and stay free of `cloudflare:*` imports, so plain Vitest can
  test them with `createApp().request(...)`. Durable Object classes live in their own files and
  are exported from `src/index.ts`.
- Responses: `{ ok: true, ... }` on success, `{ ok: false, error }` on failure. The error is a
  calm sentence a user can read; internal details go to the log without caller text.
- Parse every request body, query, header, WebSocket message and provider response with zod.
  Invalid input gets a 400 response.
- The web app and API share one origin. Send no permissive CORS headers. Check `Origin` on
  WebSocket upgrades.
- After changing `wrangler.jsonc` or adding a secret, run
  `pnpm --filter @keen/worker run types` and commit `worker-configuration.d.ts`.

## AI router (`/api/analyze`)
- Re-run redaction on every input window, even though the browser already did.
- Provider order: Groq, then Workers AI, then lexicon-only with `degraded: true`.
- 2.5 s timeout per provider (`AbortSignal.timeout`). On a schema failure, retry once with the
  zod error appended, then move to the next provider.
- Analyse a sliding window of the last 6 utterances. At most 40 model calls per live session.
  The client debounces about 1.2 s.
- Whatever a provider returns (valid output, broken JSON, an unknown enum, a timeout), the
  response must still be schema-valid. Unknown signal types are dropped.
- Write one telemetry row per call: ts, route, provider, model, latencyMs, ok, degraded, retry,
  outcome. No content.

## Session room (Durable Object `SessionRoom`)
- Roles: `station` and `guardian`. Tokens are HMAC-SHA256 with `LINK_HMAC_KEY` over session ID,
  role and expiry. Verify them with `crypto.subtle.verify`, never with string comparison.
- Use the WebSocket hibernation API.
- Messages are typed with zod: `utterance` (redacted text only), `verdict`, `alert`,
  `hangup_request`, `ack`, `presence`. The guardian spec may add more.
- At most one alert per guardian per 60 s window, including across reconnects.
- At session end, or on a 60-minute alarm: `storage.deleteAll()`, close sockets, invalidate tokens.

## Limits and failure
- Rate limits: analyze 30/min per session and 600/day per IP; sessions 20/day per IP. Over the
  limit, answer 429 with a friendly message; the UI falls back to lexicon-only.
- Free-plan quota errors are expected. Degrade and record them; never retry in a tight loop.

## Telegram (D12)
- Bot @KeenOperatorBot. The webhook route checks `X-Telegram-Bot-Api-Secret-Token` against
  `TELEGRAM_WEBHOOK_SECRET` in constant time and parses every update with zod.
- A guardian pairs with a station once (D14) by opening a `t.me/KeenOperatorBot?start=<code>`
  deep link. The code is short-lived, single-use and HMAC-signed. D1 keeps station ID, chat ID,
  nickname and language until unpairing.
- A taar over Telegram carries the station nickname, the stage, the plain label and the séance
  link. Never caller text, transcript lines or redacted tokens.
- Telegram calls use a 2.5 s timeout and never block the station. A failure is logged without
  content and the station never claims a guardian was alerted when the send failed.

## Secrets and logs
Read secrets only from `c.env`. Never log them, return them, or put them in error messages.
Never log request bodies or caller text.
