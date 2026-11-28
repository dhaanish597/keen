// Shared secret detection for the secret-guard hook and the CI/local scan.
// Reports only the kind of secret found, never the matched text.
import { readAllSecrets } from "./keychain.mjs";

export const SECRET_PATTERNS = Object.freeze([
  { name: "Groq API key", re: /gsk_[A-Za-z0-9]{40,}/ },
  { name: "Telegram bot token", re: /\b\d{8,12}:[A-Za-z0-9_-]{35}\b/ },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: "AWS access key ID", re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: "OpenAI-style API key", re: /\bsk-[A-Za-z0-9_-]{32,}\b/ },
  { name: "Private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
]);

/**
 * Builds a detector. On macOS it also flags the exact values of Keen's own
 * Keychain secrets, which catches random hex secrets that no pattern can.
 */
export function createSecretDetector({ includeKeychain = true } = {}) {
  const exactValues = includeKeychain ? Object.entries(readAllSecrets()) : [];
  return function findSecrets(text) {
    const byPattern = SECRET_PATTERNS.filter(({ re }) => re.test(text)).map(({ name }) => name);
    const byValue = exactValues
      .filter(([, value]) => value.length >= 16 && text.includes(value))
      .map(([name]) => `value of keen.${name}`);
    return [...new Set([...byPattern, ...byValue])];
  };
}
