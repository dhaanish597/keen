import { describe, expect, it } from "vitest";
import { sendTaar } from "../../../src/telegram/send-taar.ts";
import { renderTaar, callbackDataFor } from "../../../src/telegram/taar.ts";
import { verifyToken } from "../../../src/signing/tokens.ts";
import type { InlineKeyboard, TelegramClient } from "../../../src/telegram/client.ts";
import { META } from "../room/helpers.ts";
const KEY = "taar-test-key-000000000000000000";
describe("sendTaar (R11.1, P27)", () => {
  it("sends exactly renderTaar of the nickname, stage, language and links, with a guardian token bound to the room", async () => {
    const calls: { chatId: number; text: string; markup?: InlineKeyboard }[] = [];
    const client: TelegramClient = { async sendMessage(chatId, text, markup) { calls.push({ chatId, text, ...(markup ? { markup } : {}) }); return { ok: true }; } };
    const ok = await sendTaar(client, KEY, META, { gid: "guardian0001", chatId: 99, alertId: "a1", stage: 4, lang: "hi" });
    expect(ok).toBe(true);
    const call = calls[0];
    const url = (call?.markup?.inline_keyboard[0]?.[0] as { url: string }).url;
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(`${META.origin}/seance/${META.sessionId}`);
    expect(parsed.search).toBe("");
    const claims = await verifyToken(parsed.hash.replace(/^#t=/, ""), KEY, Math.floor(META.createdAt / 1000));
    expect(claims).toMatchObject({ sessionId: META.sessionId, stationId: META.stationId, role: "guardian", gid: "guardian0001", exp: Math.floor(META.expiresAt / 1000) });
    const expected = renderTaar({ nickname: META.nickname, stage: 4, lang: "hi", seanceUrl: url, callbackData: callbackDataFor(META.sessionId, "guardian0001") });
    expect(call).toEqual({ chatId: 99, text: expected.text, markup: expected.reply_markup });
  });
  it("answers false when Telegram fails", async () => {
    const client: TelegramClient = { async sendMessage() { return { ok: false }; } };
    expect(await sendTaar(client, KEY, META, { gid: "guardian0001", chatId: 99, alertId: "a1", stage: 3, lang: "en" })).toBe(false);
  });
});
