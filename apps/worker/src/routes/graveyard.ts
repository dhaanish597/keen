// The Graveyard (replay-graveyard 8, 9, 10). A station submits a tombstone made of keys; it stays
// pending until the owner approves it with the admin bearer token; the public list shows approved
// rows only. No caller text exists in any of these requests or in the table.
import { CursorSchema, TombstoneSubmitSchema, TOMBSTONE_LIMITS } from "@keen/engine";
import { Hono } from "hono";
import type { AppEnv } from "../app.ts";
import { checkAdmin } from "../graveyard/admin-auth.ts";
import { dayWithinOne, indiaDay } from "../graveyard/day.ts";
import type { GraveyardDeps, GraveyardDepsFactory } from "../graveyard/deps.ts";
import { adminCheck, sessionSubject, submitChecks } from "../graveyard/limits.ts";
import { clientKey } from "../limits/client-key.ts";
import { TombstoneIdSchema, readParam } from "./params.ts";
import { verifyToken } from "../signing/tokens.ts";
import { type Ctx, bearer, fail, readBody } from "../stations/http.ts";
import { t } from "../telegram/strings.ts";
const NO_STORE = "no-store";
const PUBLIC_CACHE = "public, max-age=300";
const clientOf = (c: Ctx, deps: GraveyardDeps): Promise<string> =>
  clientKey(c.req.header("cf-connecting-ip") ?? "unknown", deps.key);
/** The session claims when the request carries a genuine, unexpired station token. */
async function stationSession(c: Ctx, deps: GraveyardDeps): Promise<string | null> {
  const token = bearer(c);
  const claims = token === null ? null : await verifyToken(token, deps.key, Math.floor(deps.now() / 1000));
  return claims?.role === "station" ? claims.sessionId : null;
}
const submit = (factory: GraveyardDepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const sessionId = await stationSession(c, deps);
  if (sessionId === null) return fail(c, 401, "api.error.unauthorized");
  const body = await readBody(c, TombstoneSubmitSchema);
  if (!body.ok) return body.res;
  if (!dayWithinOne(body.data.day, deps.now())) return fail(c, 400, "api.error.bad_request");
  const checks = submitChecks(await sessionSubject(deps.key, sessionId), await clientOf(c, deps), deps.now());
  if (!(await deps.counters.tryConsume(checks)).every(Boolean)) return fail(c, 429, "api.error.rate_limited");
  const id = deps.newId();
  await deps.repo.insert({ ...body.data, id, status: "pending", approvedDay: null });
  c.header("Cache-Control", NO_STORE);
  return c.json({ ok: true as const, id, status: "pending" as const }, 201);
};
const listPublic = (factory: GraveyardDepsFactory) => async (c: Ctx): Promise<Response> => {
  const raw = c.req.query("cursor");
  const cursor = raw === undefined ? null : CursorSchema.safeParse(raw);
  if (cursor !== null && !cursor.success) {
    c.header("Cache-Control", NO_STORE);
    return fail(c, 400, "api.error.bad_request");
  }
  const page = await factory(c.env).repo.listApproved(cursor?.data ?? null, TOMBSTONE_LIMITS.pageSize);
  c.header("Cache-Control", PUBLIC_CACHE);
  return c.json({ ok: true as const, tombstones: page.tombstones, nextCursor: page.nextCursor });
};
/** Counts the call, then checks the token. Null means the caller may go on. */
async function guardAdmin(c: Ctx, deps: GraveyardDeps): Promise<Response | null> {
  const [admitted] = await deps.counters.tryConsume([adminCheck(await clientOf(c, deps), deps.now())]);
  if (admitted !== true) return fail(c, 429, "api.error.rate_limited");
  const verdict = await checkAdmin(c.req.header("authorization"), deps.adminToken);
  if (verdict === "ok") return null;
  c.header("Cache-Control", NO_STORE);
  if (verdict === "unconfigured") return c.json({ ok: false as const, error: t("en", "api.error.not_ready") }, 503);
  c.header("WWW-Authenticate", "Bearer");
  return fail(c, 401, "api.error.unauthorized");
}
const listPending = (factory: GraveyardDepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const refused = await guardAdmin(c, deps);
  if (refused !== null) return refused;
  c.header("Cache-Control", NO_STORE);
  return c.json({ ok: true as const, tombstones: await deps.repo.listPending(TOMBSTONE_LIMITS.pendingPageSize) });
};
const moderate = (factory: GraveyardDepsFactory, action: "approve" | "reject") => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const refused = await guardAdmin(c, deps);
  if (refused !== null) return refused;
  c.header("Cache-Control", NO_STORE);
  const param = readParam(c, "id", TombstoneIdSchema);
  if (!param.ok) return param.res;
  const id = param.data;
  const done = action === "approve" ? await deps.repo.approve(id, indiaDay(deps.now())) : await deps.repo.reject(id);
  return done ? c.json({ ok: true as const, id }) : fail(c, 404, "api.error.not_found");
};
export function graveyardRoutes(factory: GraveyardDepsFactory): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.post("/api/graveyard", submit(factory));
  app.get("/api/graveyard", listPublic(factory));
  app.get("/api/graveyard/pending", listPending(factory));
  app.post("/api/graveyard/:id/approve", moderate(factory, "approve"));
  app.post("/api/graveyard/:id/reject", moderate(factory, "reject"));
  return app;
}
