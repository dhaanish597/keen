// Telegram updates: parsed with zod, then classified into the few things Keen does (R12.2).
// The schema keeps only ids, the language code and the command text. Names and usernames are
// stripped at parse time, so nothing can store them (R4.4).
import { z } from "zod";
import type { Lang } from "@keen/engine";
const Chat = z.object({ id: z.int(), type: z.string().max(20) });
const From = z.object({ id: z.int(), is_bot: z.boolean().optional(), language_code: z.string().max(20).optional() });
export const TelegramUpdateSchema = z.object({
  update_id: z.int(),
  message: z.object({ message_id: z.int(), from: From.optional(), chat: Chat, text: z.string().max(4096).optional() }).optional(),
  callback_query: z.object({
    id: z.string().max(100), from: From,
    message: z.object({ message_id: z.int(), chat: Chat }).optional(), data: z.string().max(100).optional(),
  }).optional(),
});
export type TelegramUpdate = z.infer<typeof TelegramUpdateSchema>;
export type UpdateAction =
  | Readonly<{ kind: "start"; code: string | null; chatId: number; lang: Lang }>
  | Readonly<{ kind: "stop"; chatId: number; lang: Lang }>
  | Readonly<{ kind: "hangup"; callbackId: string; sessionId: string; gid: string; chatId: number; lang: Lang }>
  | Readonly<{ kind: "ignore" }>;
const IGNORE: UpdateAction = { kind: "ignore" };
const START = /^\/start(?:@keenoperatorbot)?(?:\s+(.*))?$/i;
const STOP = /^\/stop(?:@keenoperatorbot)?$/i;
const CODE = /^[A-Za-z0-9_-]{1,64}$/;
const HANGUP = /^H([A-Za-z0-9_-]{16})([A-Za-z0-9_-]{12})$/;
function langOf(code: string | undefined): Lang {
  const base = (code ?? "").toLowerCase().split("-")[0];
  return base === "hi" || base === "ta" ? base : "en";
}
function fromMessage(update: TelegramUpdate): UpdateAction {
  const m = update.message;
  if (m === undefined || m.text === undefined || m.chat.type !== "private" || m.from?.is_bot === true) return IGNORE;
  const text = m.text.trim();
  const lang = langOf(m.from?.language_code);
  const start = START.exec(text);
  if (start !== null) return { kind: "start", code: CODE.test(start[1] ?? "") ? (start[1] as string) : null, chatId: m.chat.id, lang };
  return STOP.test(text) ? { kind: "stop", chatId: m.chat.id, lang } : IGNORE;
}
function fromCallback(update: TelegramUpdate): UpdateAction {
  const q = update.callback_query;
  const match = q?.data === undefined ? null : HANGUP.exec(q.data);
  if (q === undefined || match === null || q.message === undefined || q.from.is_bot === true) return IGNORE;
  const [, sessionId = "", gid = ""] = match;
  return { kind: "hangup", callbackId: q.id, sessionId, gid, chatId: q.message.chat.id, lang: langOf(q.from.language_code) };
}
export function classifyUpdate(update: TelegramUpdate): UpdateAction {
  return update.callback_query !== undefined ? fromCallback(update) : fromMessage(update);
}
