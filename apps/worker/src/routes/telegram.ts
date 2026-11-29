// `POST /api/telegram/webhook` (D12, R12). Only Telegram may call it: the secret header is compared
// in constant time before anything else happens. Replies go back in the response body, so they
// cost no subrequest. Nothing here logs an update, a chat id or caller text.
import { Hono } from "hono";
import type { AppEnv } from "../app.ts";
import { log } from "../log.ts";
import type { Lang } from "@keen/engine";
import { constantTimeEqual } from "../signing/hmac.ts";
import { readPairingCode } from "../signing/pairing-code.ts";
import type { Deps, DepsFactory } from "../stations/deps.ts";
import type { Ctx } from "../stations/http.ts";
import { liveRoom, pairGuardian } from "../stations/service.ts";
import { type UpdateAction, TelegramUpdateSchema, classifyUpdate } from "../telegram/update.ts";
import { type Params, t } from "../telegram/strings.ts";
import type { LocaleKey } from "@keen/engine/switchboard";
const MAX_BODY_CHARS = 16_384;
type Start = Extract<UpdateAction, { kind: "start" }>;
type Hangup = Extract<UpdateAction, { kind: "hangup" }>;
type Reply = Record<string, unknown> | null;
const text = (chatId: number, lang: Lang, key: LocaleKey, params?: Params): Reply =>
  ({ method: "sendMessage", chat_id: chatId, text: t(lang, key, params) });
const answer = (id: string, lang: Lang, key?: LocaleKey, params?: Params): Reply =>
  ({ method: "answerCallbackQuery", callback_query_id: id, ...(key ? { text: t(lang, key, params) } : {}) });
async function onStart(deps: Deps, a: Start): Promise<Reply> {
  if (a.code === null) return text(a.chatId, a.lang, "taar.telegram.help");
  const claims = await readPairingCode(a.code, deps.key, Math.floor(deps.now() / 1000));
  const station = claims === null ? null : await deps.repo.getStation(claims.stationId);
  if (claims === null || station === null) return text(a.chatId, a.lang, "taar.telegram.expired");
  const out = await pairGuardian(deps, station, claims.nonce, { channel: "telegram", chatId: a.chatId, lang: a.lang });
  const key: Record<string, LocaleKey> = { used: "taar.telegram.used", expired: "taar.telegram.expired", full: "taar.telegram.full" };
  const reply = out.result === "paired" || out.result === "already_paired" ? "taar.telegram.paired" : (key[out.result] ?? "taar.telegram.expired");
  return text(a.chatId, a.lang, reply, { nickname: station.nickname });
}
async function onStop(deps: Deps, a: Extract<UpdateAction, { kind: "stop" }>): Promise<Reply> {
  const rows = await deps.repo.deleteChat(a.chatId);
  if (rows.length === 0) return text(a.chatId, a.lang, "taar.telegram.help");
  const names: string[] = [];
  for (const row of rows) {
    await deps.rooms.removeGuardian(liveRoom(row.stationId), row.id).catch(() => log({ event: "room_call_failed", kind: "remove_guardian" }));
    const station = await deps.repo.getStation(row.stationId);
    if (station !== null) names.push(station.nickname);
  }
  return text(a.chatId, a.lang, "taar.telegram.unpaired", { nickname: [...new Set(names)].join(", ") });
}
async function onHangup(deps: Deps, a: Hangup): Promise<Reply> {
  const row = await deps.repo.findGuardian(a.gid);
  // R12.4: no row, or another chat pressed the button, means the room hears nothing.
  if (row === null || row.channel !== "telegram" || row.chatId !== a.chatId) return answer(a.callbackId, a.lang);
  const station = await deps.repo.getStation(row.stationId);
  const result = await deps.rooms.telegramHangup(liveRoom(row.stationId), { sessionId: a.sessionId, gid: row.id, chatId: a.chatId });
  const nickname = station?.nickname ?? "";
  const keys = { sent: "taar.telegram.hangup_sent", offline: "taar.telegram.station_offline", expired: "taar.telegram.expired" } as const;
  return result === "ignored" ? answer(a.callbackId, row.lang) : answer(a.callbackId, row.lang, keys[result], { nickname });
}
async function handle(deps: Deps, action: UpdateAction): Promise<Reply> {
  if (action.kind === "start") return onStart(deps, action);
  if (action.kind === "stop") return onStop(deps, action);
  return action.kind === "hangup" ? onHangup(deps, action) : null;
}
const webhook = (factory: DepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const header = c.req.header("x-telegram-bot-api-secret-token") ?? "";
  // An unset secret must never match an empty header: fail closed (P25).
  if (deps.webhookSecret.length === 0 || !(await constantTimeEqual(header, deps.webhookSecret))) {
    return c.json({ ok: false as const, error: "Unauthorized" }, 401);
  }
  const body = await c.req.text();
  let json: unknown = null;
  try {
    json = body.length > MAX_BODY_CHARS ? null : JSON.parse(body);
  } catch {
    json = null;
  }
  const update = TelegramUpdateSchema.safeParse(json);
  const reply = update.success ? await handle(deps, classifyUpdate(update.data)) : null;
  return reply === null ? c.json({ ok: true as const }) : c.json(reply);
};
export function telegramRoutes(factory: DepsFactory): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.post("/api/telegram/webhook", webhook(factory));
  return app;
}
