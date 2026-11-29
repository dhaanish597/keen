// `GET /api/seance/status`: is this guardian's call still on? A browser cannot read why an upgrade
// failed (it sees close 1006 either way), so the séance asks here after a run of failed connects.
// The guardian token travels in `Authorization: Bearer`, never in the query string or a log.
import { Hono } from "hono";
import type { AppEnv } from "../app.ts";
import { seanceStatusCheck } from "../limits/policy.ts";
import { roomName, verifyToken } from "../signing/tokens.ts";
import type { DepsFactory } from "../stations/deps.ts";
import { type Ctx, bearer, fail } from "../stations/http.ts";
import { clientOf } from "../stations/limits.ts";
const status = (factory: DepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const now = deps.now();
  const client = await clientOf(c.req.raw, deps);
  const [admitted] = await deps.counters.tryConsume([seanceStatusCheck(client, now)]);
  if (admitted !== true) return fail(c, 429, "api.error.rate_limited");
  const token = bearer(c);
  const claims = token === null ? null : await verifyToken(token, deps.key, Math.floor(now / 1000));
  if (claims === null || claims.role !== "guardian") return fail(c, 401, "api.error.unauthorized");
  const live = await deps.rooms.isLive(roomName(claims), claims.sessionId);
  return c.json({ ok: true as const, state: live ? ("live" as const) : ("ended" as const) }, 200, { "cache-control": "no-store" });
};
export function seanceRoutes(factory: DepsFactory): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.get("/api/seance/status", status(factory));
  return app;
}
