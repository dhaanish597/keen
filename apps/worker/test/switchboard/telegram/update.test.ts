import { describe, expect, it } from "vitest";
import { TelegramUpdateSchema, classifyUpdate } from "../../../src/telegram/update.ts";
const CODE = `S${"a".repeat(16)}${"b".repeat(10)}0000zzz${"c".repeat(22)}`;
const message = (text: unknown, extra: Record<string, unknown> = {}, from: Record<string, unknown> = {}) => ({
  update_id: 1,
  message: { message_id: 5, from: { id: 777, is_bot: false, first_name: "Private Name", username: "privateuser", ...from }, chat: { id: 777, type: "private" }, text, ...extra },
});
const classify = (raw: unknown) => classifyUpdate(TelegramUpdateSchema.parse(raw));
describe("classifyUpdate (R12.2, R4.1)", () => {
  it("/start <code> starts pairing with the chat and the language from Telegram", () => {
    expect(classify(message(`/start ${CODE}`))).toEqual({ kind: "start", code: CODE, chatId: 777, lang: "en" });
    expect(classify(message(`/start ${CODE}`, {}, { language_code: "hi" }))).toMatchObject({ lang: "hi" });
    expect(classify(message(`/start ${CODE}`, {}, { language_code: "ta-IN" }))).toMatchObject({ lang: "ta" });
    expect(classify(message(`/start ${CODE}`, {}, { language_code: "fr" }))).toMatchObject({ lang: "en" });
    expect(classify(message(`/start ${CODE}`, {}, { language_code: "hr" }))).toMatchObject({ lang: "en" });
  });
  it("/start@KeenOperatorBot <code> works in any case", () => {
    expect(classify(message(`/start@KeenOperatorBot ${CODE}`))).toMatchObject({ kind: "start", code: CODE });
    expect(classify(message(`/START@keenoperatorbot  ${CODE} `))).toMatchObject({ kind: "start", code: CODE });
  });
  it("a bare /start, or one with a payload that cannot be a code, is a start with no code", () => {
    expect(classify(message("/start"))).toEqual({ kind: "start", code: null, chatId: 777, lang: "en" });
    expect(classify(message("/start@KeenOperatorBot"))).toMatchObject({ kind: "start", code: null });
    expect(classify(message("/start not a code"))).toMatchObject({ kind: "start", code: null });
    expect(classify(message(`/start ${"a".repeat(65)}`))).toMatchObject({ kind: "start", code: null });
  });
  it("/stop is a stop, with or without the bot name", () => {
    expect(classify(message("/stop"))).toEqual({ kind: "stop", chatId: 777, lang: "en" });
    expect(classify(message("/stop@KeenOperatorBot"))).toMatchObject({ kind: "stop" });
  });
  it("a Hang up now callback names the session, guardian and the pressing chat", () => {
    const update = { update_id: 2, callback_query: { id: "cb1", from: { id: 777, is_bot: false, language_code: "ta" }, message: { message_id: 9, chat: { id: 777, type: "private" } }, data: `Hsess-aaaaaaaaaaaguardian0001` } };
    expect(classify(update)).toEqual({ kind: "hangup", callbackId: "cb1", sessionId: "sess-aaaaaaaaaaa", gid: "guardian0001", chatId: 777, lang: "ta" });
  });
  it.each([
    ["edited messages", { update_id: 3, edited_message: { message_id: 1, chat: { id: 1, type: "private" }, text: "/stop" } }],
    ["channel posts", { update_id: 3, channel_post: { message_id: 1, chat: { id: 1, type: "channel" }, text: "/stop" } }],
    ["plain text", message("hello there")],
    ["a text that only looks like a command", message("please /stop")],
    ["an unknown command", message("/help")],
    ["a message with no text", message(undefined)],
    ["a group chat", { update_id: 4, message: { message_id: 1, from: { id: 5, is_bot: false }, chat: { id: -100, type: "group" }, text: "/stop" } }],
    ["a message from a bot", message("/stop", {}, { is_bot: true })],
    ["a callback with unknown data", { update_id: 5, callback_query: { id: "c", from: { id: 1 }, message: { message_id: 1, chat: { id: 1, type: "private" } }, data: "X123" } }],
    ["a callback with no message", { update_id: 5, callback_query: { id: "c", from: { id: 1 }, data: `Hsess-aaaaaaaaaaaguardian0001` } }],
    ["a callback with long data", { update_id: 5, callback_query: { id: "c", from: { id: 1 }, message: { message_id: 1, chat: { id: 1, type: "private" } }, data: `Hsess-aaaaaaaaaaaguardian0001x` } }],
    ["an empty update", { update_id: 6 }],
  ])("ignores %s", (_name, raw) => {
    expect(classify(raw)).toEqual({ kind: "ignore" });
  });
  it("rejects junk at the schema, so the webhook can answer 200 and do nothing", () => {
    for (const junk of [null, 5, "x", [], {}, { update_id: "1" }, { update_id: 1, message: 5 }, { update_id: 1, message: { chat: {} } }]) {
      expect(TelegramUpdateSchema.safeParse(junk).success).toBe(false);
    }
  });
  it("keeps no name, username or message text in the parsed update beyond the command text", () => {
    const parsed = TelegramUpdateSchema.parse(message("/stop"));
    expect(JSON.stringify(parsed)).not.toContain("Private Name");
    expect(JSON.stringify(parsed)).not.toContain("privateuser");
  });
});
