// `GET /ws/sessions/:id?role=…`: checks Origin, then the token in Sec-WebSocket-Protocol, then hands
// the upgrade to the session's room. Check order is 403, 400 (malformed :id, S6), 401, 410 (R8.3). The token never appears
// in the URL, so it never reaches the request logs (D15).
import { Hono } from "hono";
import type { AppEnv } from "../app.ts";
import { SessionIdSchema, readParam } from "./params.ts";
import { verifyToken, roomName, type TokenClaims } from "../signing/tokens.ts";
import type { DepsFactory } from "../stations/deps.ts";
import { type Ctx, fail } from "../stations/http.ts";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
export function originAllowed(origin: string | null, requestUrl: URL): boolean {
  if (origin === null) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.origin === requestUrl.origin) return true;
  return LOCAL_HOSTS.has(parsed.hostname) && LOCAL_HOSTS.has(requestUrl.hostname) && parsed.protocol === requestUrl.protocol;
}
function tokenFromProtocols(header: string | null): string | null {
  const protocols = (header ?? "").split(",").map((p) => p.trim());
  if (!protocols.includes("keen.v1")) return null;
  const token = protocols.find((p) => p.startsWith("keen.token."));
  return token === undefined ? null : token.slice("keen.token.".length);
}
async function claimsFor(c: Ctx, key: string, now: number): Promise<TokenClaims | null> {
  const token = tokenFromProtocols(c.req.header("sec-websocket-protocol") ?? null);
  const claims = token === null ? null : await verifyToken(token, key, Math.floor(now / 1000));
  const role = c.req.query("role");
  if (claims === null || claims.sessionId !== c.req.param("id") || claims.role !== role) return null;
  return claims;
}
function forward(c: Ctx, claims: TokenClaims): Request {
  const headers = new Headers(c.req.raw.headers);
  for (const name of ["x-keen-role", "x-keen-gid", "x-keen-session"]) headers.delete(name);
  headers.set("x-keen-role", claims.role);
  headers.set("x-keen-session", claims.sessionId);
  if (claims.gid !== null) headers.set("x-keen-gid", claims.gid);
  return new Request(c.req.raw, { headers });
}
const upgrade = (factory: DepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket upgrade", { status: 426 });
  if (!originAllowed(c.req.header("origin") ?? null, new URL(c.req.url))) return fail(c, 403, "api.error.forbidden");
  if (!readParam(c, "id", SessionIdSchema).ok) return fail(c, 400, "api.error.bad_request");
  const claims = await claimsFor(c, deps.key, deps.now());
  if (claims === null) return fail(c, 401, "api.error.unauthorized");
  const response = await deps.rooms.connect(roomName(claims), forward(c, claims));
  return response.status === 410 ? fail(c, 410, "api.error.ended") : response;
};
export function wsRoutes(factory: DepsFactory): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.get("/ws/sessions/:id", upgrade(factory));
  return app;
}
