// Registers @KeenOperatorBot's webhook (guardian-switchboard 8.2, D12). Everything that touches the
// outside world is injected: `fetch`, `readSecret`, `out` and `err`. The bot token and the webhook
// secret are used for the request only. Output is limited to Telegram's `ok` and `description`
// and, for getWebhookInfo, `url`, `pending_update_count` and `last_error_message`; anything that
// matches a secret is scrubbed before it is printed.
export const WEBHOOK_URL = "https://keen.keen-operator.workers.dev/api/telegram/webhook";
export const ALLOWED_UPDATES = Object.freeze(["message", "callback_query"]);
export const BOT_COMMANDS = Object.freeze([
  Object.freeze({ command: "start", description: "Pair with a station" }),
  Object.freeze({ command: "stop", description: "Stop getting taar" }),
  Object.freeze({ command: "help", description: "How pairing works" }),
]);
const TIMEOUT_MS = 10_000;
// Telegram accepts 1 to 256 characters from A-Z, a-z, 0-9, "_" and "-" as secret_token.
const SECRET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;

function scrubber(secrets) {
  const parts = secrets.flatMap((s) => (s.includes(":") ? [s, ...s.split(":")] : [s])).filter((s) => s.length >= 6);
  return (text) => parts.reduce((acc, s) => acc.split(s).join("[redacted]"), String(text ?? ""));
}

async function telegram(deps, token, method, body) {
  try {
    const response = await deps.fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const parsed = await response.json().catch(() => null);
    const ok = response.status === 200 && parsed?.ok === true;
    return { ok, description: typeof parsed?.description === "string" ? parsed.description : "", result: parsed?.result };
  } catch (error) {
    // The message of a fetch error can quote the request URL, which holds the token: name only.
    return { ok: false, description: `request failed (${error?.name ?? "Error"})`, result: undefined };
  }
}

function report(deps, scrub, method, r) {
  deps.out(`${method}: ok: ${r.ok}${r.description ? ` description: ${scrub(r.description)}` : ""}`);
}

async function printInfo(deps, scrub, token) {
  const r = await telegram(deps, token, "getWebhookInfo", {});
  report(deps, scrub, "getWebhookInfo", r);
  if (!r.ok) return false;
  const info = r.result ?? {};
  deps.out(`url: ${scrub(info.url ?? "")}`);
  deps.out(`pending_update_count: ${Number.isInteger(info.pending_update_count) ? info.pending_update_count : 0}`);
  deps.out(`last_error_message: ${info.last_error_message ? scrub(info.last_error_message) : "none"}`);
  return true;
}

function readSecrets(deps) {
  const token = deps.readSecret("TELEGRAM_BOT_TOKEN");
  const secret = deps.readSecret("TELEGRAM_WEBHOOK_SECRET");
  const missing = [
    ...(token ? [] : ["keen.TELEGRAM_BOT_TOKEN"]),
    ...(secret ? [] : ["keen.TELEGRAM_WEBHOOK_SECRET"]),
  ];
  return { token, secret, missing };
}

/** Returns the process exit code. `argv` is the flags after the script name. */
export async function runTelegramWebhook(argv, deps) {
  const infoOnly = argv.includes("--info");
  if (argv.some((a) => a !== "--info")) {
    deps.err("usage: telegram-webhook [--info]");
    return 2;
  }
  const { token, secret, missing } = readSecrets(deps);
  if (missing.length > 0) {
    deps.err(`missing in the Keychain: ${missing.join(", ")} (run pnpm secrets:check)`);
    return 1;
  }
  const scrub = scrubber([token, secret]);
  if (infoOnly) return (await printInfo(deps, scrub, token)) ? 0 : 1;
  if (!SECRET_TOKEN_PATTERN.test(secret)) {
    deps.err("keen.TELEGRAM_WEBHOOK_SECRET must use only A-Z, a-z, 0-9, _ and - (Telegram rule)");
    return 1;
  }
  const hook = await telegram(deps, token, "setWebhook", {
    url: WEBHOOK_URL,
    secret_token: secret,
    allowed_updates: [...ALLOWED_UPDATES],
    drop_pending_updates: true,
  });
  report(deps, scrub, "setWebhook", hook);
  if (!hook.ok) return 1;
  const commands = await telegram(deps, token, "setMyCommands", { commands: BOT_COMMANDS.map((c) => ({ ...c })) });
  report(deps, scrub, "setMyCommands", commands);
  const infoOk = await printInfo(deps, scrub, token);
  return commands.ok && infoOk ? 0 : 1;
}
