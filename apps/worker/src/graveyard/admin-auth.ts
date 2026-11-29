// Owner approval (replay-graveyard 9.1, 9.2): one bearer token, `GRAVEYARD_ADMIN_TOKEN`, compared in
// constant time. A Worker without the secret answers "unconfigured" (503) and still serves the
// public list. The token is never logged or returned.
import { constantTimeEqual } from "../signing/hmac.ts";
export type AdminCheck = "ok" | "unauthorized" | "unconfigured";
// A real token is 64 hex characters; anything shorter is a mistake, not a secret.
const MIN_SECRET_CHARS = 16;
const BEARER = /^Bearer (.+)$/;
export async function checkAdmin(header: string | undefined, secret: string | undefined): Promise<AdminCheck> {
  if (typeof secret !== "string" || secret.length < MIN_SECRET_CHARS) return "unconfigured";
  const given = BEARER.exec(header ?? "")?.[1];
  if (given === undefined) return "unauthorized";
  return (await constantTimeEqual(given, secret)) ? "ok" : "unauthorized";
}
