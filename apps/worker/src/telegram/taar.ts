// The taar: a short, stage-coded message like an Indian telegram (R11). Its input holds no caller
// text; the nickname is the only free text and was validated against `redact` at registration.
import type { Lang } from "@keen/engine";
import type { InlineKeyboard } from "./client.ts";
import { t } from "./strings.ts";
export type TaarInput = Readonly<{
  nickname: string; stage: 1 | 2 | 3 | 4 | 5; lang: Lang; seanceUrl: string; callbackData: string;
}>;
export type Taar = Readonly<{ text: string; reply_markup: InlineKeyboard }>;
const LABELS = { 1: "stage.1.plain", 2: "stage.2.plain", 3: "stage.3.plain", 4: "stage.4.plain", 5: "stage.5.plain" } as const;
/** "H" + sessionId (16) + gid (12) = 29 bytes, inside Telegram's 64-byte limit. */
export const callbackDataFor = (sessionId: string, gid: string): string => `H${sessionId}${gid}`;
export function renderTaar(input: TaarInput): Taar {
  const key = input.stage === 5 ? "taar.telegram.keen" : "taar.telegram.text";
  const label = t(input.lang, LABELS[input.stage]);
  const text = t(input.lang, key, { nickname: input.nickname, stage: input.stage, label });
  return {
    // Telegram capitals are an English-only convention; other scripts keep their own text.
    text: input.lang === "en" ? text.toUpperCase() : text,
    reply_markup: {
      inline_keyboard: [
        [{ text: t(input.lang, "taar.telegram.join"), url: input.seanceUrl }],
        [{ text: t(input.lang, "taar.telegram.hangup"), callback_data: input.callbackData }],
      ],
    },
  };
}
