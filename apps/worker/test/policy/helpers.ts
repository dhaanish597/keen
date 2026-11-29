import { Hono } from "hono";
import type { AppEnv } from "../../src/app.ts";
import { policyMiddleware } from "../../src/policy/middleware.ts";
import { unhandled } from "../../src/policy/unhandled.ts";
import { migratedD1 } from "../support/sqlite-d1.ts";
export const KEY = "test-hmac-key-0123456789-abcdefghijklmnop";
export const WEBHOOK = "webhook-secret-0123456789-abcdef";
export const ORIGIN = "https://keen.test";
export async function makeEnv(over: Record<string, unknown> = {}): Promise<Env> {
  const { db } = await migratedD1();
  return { APP_VERSION: "0", DB: db, LINK_HMAC_KEY: KEY, TELEGRAM_WEBHOOK_SECRET: WEBHOOK, ...over } as unknown as Env;
}
/** A bare app with only the policy middleware, so a test can attach its own handler to a real route. */
export function bare(attach: (app: Hono<AppEnv>) => void): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use("*", policyMiddleware);
  attach(app);
  app.onError(unhandled);
  return app;
}
export const CORS = ["access-control-allow-origin", "access-control-allow-credentials", "access-control-allow-methods", "access-control-allow-headers"];
export const API_SET: Readonly<Record<string, string>> = {
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-resource-policy": "same-origin",
};
