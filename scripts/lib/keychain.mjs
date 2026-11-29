// macOS Keychain access for Keen secrets. Values are returned to callers and
// never printed. Every secret lives under the service name "keen.<NAME>".
import { execFileSync } from "node:child_process";
import { userInfo } from "node:os";

export const SECRET_NAMES = Object.freeze([
  "GROQ_API_KEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
  "LINK_HMAC_KEY",
  "GRAVEYARD_ADMIN_TOKEN",
]);

export const serviceName = (name) => `keen.${name}`;

export function keychainAvailable() {
  return process.platform === "darwin";
}

/** Returns the secret value, or null when the entry does not exist. */
export function readSecret(name) {
  if (!keychainAvailable()) return null;
  try {
    const out = execFileSync(
      "security",
      ["find-generic-password", "-a", userInfo().username, "-s", serviceName(name), "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    const value = out.trim();
    return value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Reads every known secret. Missing entries are left out. */
export function readAllSecrets() {
  const entries = SECRET_NAMES.map((name) => [name, readSecret(name)]);
  return Object.freeze(Object.fromEntries(entries.filter(([, value]) => value !== null)));
}
