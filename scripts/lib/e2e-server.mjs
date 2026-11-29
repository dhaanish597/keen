// The Worker that serves the built web app for the Playwright suite (calm-accessibility 5.1, R12.3).
// The session-link key is random for each run, passed as a dev var and never stored or printed.
import { randomBytes } from "node:crypto";
export const E2E_PORT = 8787;
export const E2E_URL = `http://localhost:${E2E_PORT}`;
/** Arguments for `wrangler dev`: assets from apps/web/dist, a fresh LINK_HMAC_KEY, loopback only. */
export function wranglerDevArgs(key = randomBytes(32).toString("hex"), port = E2E_PORT) {
  return ["dev", "--port", String(port), "--ip", "127.0.0.1", "--var", `LINK_HMAC_KEY:${key}`];
}
/**
 * The Worker config for E2E with the Workers AI binding removed. The AI binding always runs
 * remotely, so `wrangler dev` needs a Cloudflare token for it; CI has none and E2E never calls a
 * model (the router answers lexicon-only when no provider is bound).
 */
export function withoutAiBinding(jsonc) {
  const lines = jsonc.split("\n");
  const kept = lines.filter((line) => !/^\s*"ai"\s*:\s*\{\s*"binding"\s*:\s*"AI"\s*\}\s*,?\s*$/.test(line));
  if (kept.length !== lines.length - 1) throw new Error("wrangler.jsonc: expected exactly one ai binding line");
  return kept.join("\n");
}
