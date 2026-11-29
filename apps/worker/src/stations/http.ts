// Small HTTP helpers shared by the switchboard routes: calm error bodies, JSON parsing with zod and
// bearer-credential reading. Error sentences come from the shared locale keys (api.error.*).
import type { Context } from "hono";
import type { ZodType, output } from "zod";
import type { LocaleKey } from "@keen/engine/switchboard";
import type { AppEnv } from "../app.ts";
import { t } from "../telegram/strings.ts";
export type Ctx = Context<AppEnv>;
const MAX_BODY_CHARS = 8_192;
type Status = 400 | 401 | 403 | 404 | 410 | 415 | 429;
export function fail(c: Ctx, status: Status, key: LocaleKey): Response {
  return c.json({ ok: false as const, error: t("en", key) }, status);
}
export type Body<T> = Readonly<{ ok: true; data: T } | { ok: false; res: Response }>;
export async function readBody<S extends ZodType>(c: Ctx, schema: S): Promise<Body<output<S>>> {
  const type = c.req.header("content-type")?.toLowerCase() ?? "";
  if (!type.startsWith("application/json")) return { ok: false, res: fail(c, 415, "api.error.unsupported") };
  const text = await c.req.text();
  let json: unknown;
  try {
    json = text.length > MAX_BODY_CHARS ? undefined : JSON.parse(text);
  } catch {
    json = undefined;
  }
  const parsed = schema.safeParse(json);
  if (parsed.success) return { ok: true, data: parsed.data };
  const nickname = parsed.error.issues.some((issue) => issue.path[0] === "nickname");
  return { ok: false, res: fail(c, 400, nickname ? "api.error.nickname" : "api.error.bad_request") };
}
export function bearer(c: Ctx): string | null {
  const header = c.req.header("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : null;
}
