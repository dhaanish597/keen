#!/usr/bin/env node
// Registers the Telegram webhook and bot commands, then prints getWebhookInfo (url, pending count,
// last error). Secrets come from the macOS Keychain and are never printed.
//   node scripts/telegram-webhook.mjs          setWebhook + setMyCommands + getWebhookInfo
//   node scripts/telegram-webhook.mjs --info   getWebhookInfo only
import { readSecret } from "./lib/keychain.mjs";
import { runTelegramWebhook } from "./lib/telegram-webhook.mjs";

const code = await runTelegramWebhook(process.argv.slice(2), {
  fetch: globalThis.fetch,
  readSecret,
  out: (line) => console.log(line),
  err: (line) => console.error(line),
});
process.exit(code);
