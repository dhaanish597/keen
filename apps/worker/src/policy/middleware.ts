// The policy middleware (ops-hardening R1.6, R2, R3.3, R5, R6.3, R7). It runs before every route:
//   1 Origin rule   -> 403 before the body is read
//   2 body limit    -> 413 before any parse, D1 call or model call (see body-limit.ts)
//   3 needed secrets-> 503 when one is missing (the field name is logged, never a value)
//   4 handler
//   5 on the way out: API security headers, no CORS headers, and the error envelope.
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../app.ts";
import { ENVELOPE_STRINGS, apiError, defaultKeyFor, envelope } from "../errors.ts";
import { missingSecrets } from "../env.ts";
import { log } from "../log.ts";
import { limitBody } from "./body-limit.ts";
import { applyApiHeaders } from "./headers.ts";
import { originVerdict } from "./origin.ts";
import { type RoutePolicy, matchPolicy } from "./routes.ts";
type Ctx = Parameters<MiddlewareHandler<AppEnv>>[0];
const NOT_AN_ENVELOPE = Symbol("not-an-envelope");
const STALE_BODY_HEADERS = ["content-length", "content-encoding", "transfer-encoding", "etag"] as const;
async function readEnvelopeError(res: Response): Promise<string | typeof NOT_AN_ENVELOPE> {
  try {
    const body: unknown = JSON.parse(await res.clone().text());
    const parsed = typeof body === "object" && body !== null ? (body as { ok?: unknown; error?: unknown }) : {};
    return parsed.ok === false && typeof parsed.error === "string" ? parsed.error : NOT_AN_ENVELOPE;
  } catch {
    return NOT_AN_ENVELOPE;
  }
}
/** A response whose headers can be edited. A fetched or Durable Object response cannot, so copy it. */
function editable(c: Ctx): Response {
  try {
    c.res.headers.set("x-probe", "1");
    c.res.headers.delete("x-probe");
  } catch {
    c.res = new Response(c.res.body, c.res);
  }
  return c.res;
}
/** An error response whose body is not an approved envelope is replaced by the status's own one. */
async function normalise(c: Ctx): Promise<void> {
  const res = c.res;
  if (res.status < 400) return;
  const error = await readEnvelopeError(res);
  if (error !== NOT_AN_ENVELOPE && ENVELOPE_STRINGS.includes(error)) return;
  // Hono copies the old response's headers onto a new one, so drop the ones that describe the old body.
  for (const name of STALE_BODY_HEADERS) res.headers.delete(name);
  c.res = new Response(JSON.stringify(envelope(defaultKeyFor(res.status))), { status: res.status, headers: { "content-type": "application/json" } });
}
function denied(c: Ctx, policy: RoutePolicy): boolean {
  return originVerdict({
    method: c.req.method, rule: policy.origin, origin: c.req.header("origin") ?? null,
    secFetchSite: c.req.header("sec-fetch-site") ?? null, requestUrl: c.req.url,
  }) === "deny";
}
async function guarded(c: Ctx, next: () => Promise<void>, policy: RoutePolicy): Promise<Response | void> {
  if (denied(c, policy)) return apiError(403, "api.error.forbidden");
  const size = await limitBody(c, policy.bodyLimit);
  if (size === "too_large") return apiError(413, "api.error.too_large");
  if (size === "bad_length") return apiError(400, "api.error.bad_request");
  const missing = missingSecrets(c.env, policy.needs);
  if (missing.length === 0) return next();
  for (const field of missing) log({ event: "env_missing", kind: field });
  return apiError(503, "api.error.not_ready");
}
export const policyMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const policy = matchPolicy(c.req.method, c.req.path);
  const early = policy === null ? await next() : await guarded(c, next, policy);
  if (early instanceof Response) c.res = early;
  if (c.res.status === 101) return; // a WebSocket upgrade: its headers cannot change and need not
  editable(c);
  await normalise(c);
  applyApiHeaders(c.res.headers, policy);
};
