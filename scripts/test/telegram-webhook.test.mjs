// guardian-switchboard 8.2 (R17.1, R17.2): the webhook registration script, with an injected
// fetch, readSecret and output, so nothing here touches Telegram or the Keychain.
import { describe, expect, test } from "vitest";
import {
  ALLOWED_UPDATES,
  BOT_COMMANDS,
  WEBHOOK_URL,
  runTelegramWebhook,
} from "../lib/telegram-webhook.mjs";

const TOKEN = "123456:TESTTOKEN_abcdefghijklmnopqrstuvwxyz";
const SECRET = "Secret_value-for-tests-0123456789";

function setup({ secrets = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_WEBHOOK_SECRET: SECRET }, replies = {}, fail } = {}) {
  const calls = [];
  const lines = [];
  const defaults = {
    setWebhook: { ok: true, result: true, description: "Webhook was set" },
    setMyCommands: { ok: true, result: true },
    getWebhookInfo: { ok: true, result: { url: WEBHOOK_URL, pending_update_count: 0, has_custom_certificate: false } },
  };
  const fetch = async (url, init) => {
    const method = String(url).split("/").pop();
    calls.push({ url: String(url), method, body: JSON.parse(init.body ?? "{}"), init });
    if (fail) throw fail;
    const reply = replies[method] ?? defaults[method];
    return { status: reply.status ?? 200, json: async () => reply.json ?? reply };
  };
  const deps = {
    fetch,
    readSecret: (name) => secrets[name] ?? null,
    out: (line) => lines.push(line),
    err: (line) => lines.push(line),
  };
  return { deps, calls, lines, all: () => lines.join("\n") };
}

describe("registration", () => {
  test("setWebhook gets the worker route, the secret, the allowed updates and drop_pending_updates", async () => {
    const s = setup();
    const code = await runTelegramWebhook([], s.deps);
    expect(code).toBe(0);
    const hook = s.calls.find((c) => c.method === "setWebhook");
    expect(hook.url).toBe(`https://api.telegram.org/bot${TOKEN}/setWebhook`);
    expect(hook.body).toEqual({
      url: "https://keen.keen-operator.workers.dev/api/telegram/webhook",
      secret_token: SECRET,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: true,
    });
    expect(hook.init.method).toBe("POST");
  });

  test("constants match the spec", () => {
    expect(WEBHOOK_URL).toBe("https://keen.keen-operator.workers.dev/api/telegram/webhook");
    expect(ALLOWED_UPDATES).toEqual(["message", "callback_query"]);
    expect(BOT_COMMANDS.map((c) => c.command)).toEqual(["start", "stop", "help"]);
    for (const c of BOT_COMMANDS) expect(c.description.length).toBeGreaterThan(0);
  });

  test("setMyCommands registers start, stop and help", async () => {
    const s = setup();
    await runTelegramWebhook([], s.deps);
    const cmds = s.calls.find((c) => c.method === "setMyCommands");
    expect(cmds.body.commands.map((c) => c.command)).toEqual(["start", "stop", "help"]);
  });

  test("then prints url, pending_update_count and last_error_message from getWebhookInfo", async () => {
    const s = setup({
      replies: {
        getWebhookInfo: {
          ok: true,
          result: { url: WEBHOOK_URL, pending_update_count: 2, last_error_message: "Wrong response", ip_address: "1.2.3.4" },
        },
      },
    });
    await runTelegramWebhook([], s.deps);
    const text = s.all();
    expect(text).toContain(`url: ${WEBHOOK_URL}`);
    expect(text).toContain("pending_update_count: 2");
    expect(text).toContain("last_error_message: Wrong response");
    expect(text).not.toContain("1.2.3.4");
  });

  test("--info only reads webhook info", async () => {
    const s = setup();
    const code = await runTelegramWebhook(["--info"], s.deps);
    expect(code).toBe(0);
    expect(s.calls.map((c) => c.method)).toEqual(["getWebhookInfo"]);
  });
});

describe("secrets never leak", () => {
  test("neither the token nor the secret appears in output on success", async () => {
    const s = setup();
    await runTelegramWebhook([], s.deps);
    expect(s.all()).not.toContain(TOKEN);
    expect(s.all()).not.toContain(SECRET);
    expect(s.all()).not.toContain("TESTTOKEN");
  });

  test("a Telegram description that echoes a secret is scrubbed", async () => {
    const s = setup({
      replies: {
        setWebhook: { ok: false, description: `Bad Request: bot${TOKEN} rejected ${SECRET}`, status: 400 },
      },
    });
    const code = await runTelegramWebhook([], s.deps);
    expect(code).toBe(1);
    expect(s.all()).not.toContain(TOKEN);
    expect(s.all()).not.toContain(SECRET);
    expect(s.all()).toContain("ok: false");
  });

  test("a thrown fetch error prints only its name", async () => {
    const boom = new TypeError(`request to https://api.telegram.org/bot${TOKEN}/setWebhook failed`);
    const s = setup({ fail: boom });
    const code = await runTelegramWebhook([], s.deps);
    expect(code).toBe(1);
    expect(s.all()).toContain("TypeError");
    expect(s.all()).not.toContain(TOKEN);
  });
});

describe("refusals", () => {
  test("a missing token stops before any request and names only the secret", async () => {
    const s = setup({ secrets: { TELEGRAM_WEBHOOK_SECRET: SECRET } });
    const code = await runTelegramWebhook([], s.deps);
    expect(code).toBe(1);
    expect(s.calls).toHaveLength(0);
    expect(s.all()).toContain("keen.TELEGRAM_BOT_TOKEN");
  });

  test("a missing webhook secret stops before any request", async () => {
    const s = setup({ secrets: { TELEGRAM_BOT_TOKEN: TOKEN } });
    expect(await runTelegramWebhook([], s.deps)).toBe(1);
    expect(s.calls).toHaveLength(0);
    expect(s.all()).toContain("keen.TELEGRAM_WEBHOOK_SECRET");
  });

  test("a secret Telegram would reject (characters outside A-Z a-z 0-9 _ -) is refused locally", async () => {
    const s = setup({ secrets: { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_WEBHOOK_SECRET: "has space and $ign" } });
    expect(await runTelegramWebhook([], s.deps)).toBe(1);
    expect(s.calls).toHaveLength(0);
    expect(s.all()).not.toContain("has space");
  });

  test("an unknown flag is refused", async () => {
    const s = setup();
    expect(await runTelegramWebhook(["--nope"], s.deps)).toBe(2);
    expect(s.calls).toHaveLength(0);
  });

  test("a failing setWebhook skips setMyCommands and exits 1", async () => {
    const s = setup({ replies: { setWebhook: { ok: false, description: "Unauthorized", status: 401 } } });
    expect(await runTelegramWebhook([], s.deps)).toBe(1);
    expect(s.calls.map((c) => c.method)).toEqual(["setWebhook"]);
  });

  test("a non-JSON reply is reported without throwing", async () => {
    const s = setup();
    s.deps.fetch = async () => ({ status: 502, json: async () => { throw new SyntaxError("Unexpected token <"); } });
    expect(await runTelegramWebhook([], s.deps)).toBe(1);
    expect(s.all()).toContain("ok: false");
  });
});
