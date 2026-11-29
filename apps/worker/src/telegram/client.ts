// Minimal Telegram Bot API client. It never throws, gives up after 2.5 s so a slow Telegram cannot
// hold the station (R10.6), and logs only the method and HTTP status (R18.3), as a closed `telegram_failed` event.
import { log, type LogEvent } from "../log.ts";
export const TELEGRAM_TIMEOUT_MS = 2500;
export type InlineButton = Readonly<{ text: string } & ({ url: string } | { callback_data: string })>;
export type InlineKeyboard = Readonly<{ inline_keyboard: readonly (readonly InlineButton[])[] }>;
export type TelegramResult = Readonly<{ ok: boolean }>;
export interface TelegramClient {
  sendMessage(chatId: number, text: string, replyMarkup?: InlineKeyboard): Promise<TelegramResult>;
}
type Options = Readonly<{
  token: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  log?: (event: LogEvent) => void;
}>;
async function call(options: Options, method: string, body: Record<string, unknown>): Promise<TelegramResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const write = options.log ?? ((event: LogEvent) => log(event));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? TELEGRAM_TIMEOUT_MS);
  let status = 0;
  try {
    const response = await fetchFn(`https://api.telegram.org/bot${options.token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    status = response.status;
    const parsed: unknown = await response.json().catch(() => null);
    const ok = response.status === 200 && typeof parsed === "object" && parsed !== null && (parsed as { ok?: unknown }).ok === true;
    if (!ok) write({ event: "telegram_failed", provider: "telegram", route: method, status });
    return { ok };
  } catch {
    write({ event: "telegram_failed", provider: "telegram", route: method, status });
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}
export function createTelegramClient(options: Options): TelegramClient {
  return {
    sendMessage: (chatId, text, replyMarkup) =>
      call(options, "sendMessage", { chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
  };
}
