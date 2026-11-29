import { afterEach, describe, expect, it, vi } from "vitest";
import { TELEGRAM_TIMEOUT_MS, createTelegramClient } from "../../../src/telegram/client.ts";
const TOKEN = "123456:fake-test-token-not-real";
afterEach(() => vi.useRealTimers());
const okResponse = (body: unknown = { ok: true, result: {} }, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function client(fetchFn: typeof fetch, logs: unknown[][] = []) {
  return createTelegramClient({ token: TOKEN, fetchFn, log: (...args: unknown[]) => { logs.push(args); } });
}
describe("Telegram API client (R10.6, R18.3)", () => {
  it("posts JSON to the bot method URL and answers ok on 200 with ok: true", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return okResponse(); }) as unknown as typeof fetch;
    expect(await client(fetchFn).sendMessage(42, "hello", { inline_keyboard: [] })).toEqual({ ok: true });
    expect(calls[0]?.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ chat_id: 42, text: "hello", reply_markup: { inline_keyboard: [] } });
    expect(new Headers(calls[0]?.init.headers).get("content-type")).toBe("application/json");
    expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
  });
  it("answers ok: false on 4xx, 5xx and on 200 with ok: false", async () => {
    for (const res of [okResponse({ ok: false }, 400), okResponse({ ok: false }, 403), okResponse({}, 500), okResponse({ ok: false }, 200), new Response("<html>", { status: 200 })]) {
      expect(await client((async () => res) as unknown as typeof fetch).sendMessage(1, "x")).toEqual({ ok: false });
    }
  });
  it("answers ok: false when fetch throws, and does not throw", async () => {
    const fetchFn = (async () => { throw new Error("network down"); }) as unknown as typeof fetch;
    expect(await client(fetchFn).sendMessage(1, "x")).toEqual({ ok: false });
  });
  it("aborts after 2.5 s", async () => {
    vi.useFakeTimers();
    expect(TELEGRAM_TIMEOUT_MS).toBe(2500);
    const fetchFn = ((_: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })) as unknown as typeof fetch;
    const pending = client(fetchFn).sendMessage(1, "x");
    await vi.advanceTimersByTimeAsync(2499);
    let settled = false;
    void pending.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ ok: false });
  });
  it("logs the method and status only: no token, chat id, text or body", async () => {
    const logs: unknown[][] = [];
    await client((async () => okResponse({ ok: false, description: "chat 777 secret text" }, 403)) as unknown as typeof fetch, logs).sendMessage(777, "secret text");
    await client((async () => { throw new Error(`boom ${TOKEN} 777`); }) as unknown as typeof fetch, logs).sendMessage(777, "secret text");
    expect(logs).toHaveLength(2);
    expect(logs[0]).toEqual([{ event: "telegram_failed", provider: "telegram", route: "sendMessage", status: 403 }]);
    expect(logs[1]).toEqual([{ event: "telegram_failed", provider: "telegram", route: "sendMessage", status: 0 }]);
    const text = JSON.stringify(logs);
    for (const secret of [TOKEN, "777", "secret text", "boom"]) expect(text).not.toContain(secret);
  });
});
