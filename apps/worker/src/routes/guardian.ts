// Séance guardian routes: is there a call (R5.3), and unpair this browser (R6.1).
import { Hono } from "hono";
import type { AppEnv } from "../app.ts";
import { verifyGuardianKey } from "../signing/credentials.ts";
import { signToken } from "../signing/tokens.ts";
import type { Deps, DepsFactory } from "../stations/deps.ts";
import { type Ctx, bearer, fail } from "../stations/http.ts";
import type { GuardianRow, StationRow } from "../stations/repo.ts";
import { afterUnpair, liveRoom } from "../stations/service.ts";
type Authed = Readonly<{ ok: true; guardian: GuardianRow; station: StationRow } | { ok: false; res: Response }>;
/** A guardian key counts only while its guardian row exists and belongs to that station. */
async function requireGuardian(c: Ctx, deps: Deps): Promise<Authed> {
  const value = bearer(c);
  const claims = value === null ? null : await verifyGuardianKey(value, deps.key);
  const guardian = claims === null ? null : await deps.repo.findGuardian(claims.gid);
  const station = guardian === null ? null : await deps.repo.getStation(guardian.stationId);
  const valid = claims !== null && guardian !== null && station !== null && guardian.stationId === claims.stationId && guardian.channel === "seance";
  return valid ? { ok: true, guardian, station } : { ok: false, res: fail(c, 401, "api.error.unauthorized") };
}
const live = (factory: DepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const auth = await requireGuardian(c, deps);
  if (!auth.ok) return auth.res;
  const found = await deps.rooms.liveFor(liveRoom(auth.station.id), auth.guardian.id);
  if (found === null) return c.json({ ok: true as const, live: false as const });
  const claims = { sessionId: found.sessionId, stationId: auth.station.id, role: "guardian" as const, gid: auth.guardian.id, exp: Math.floor(found.expiresAt / 1000) };
  return c.json({ ok: true as const, live: true as const, sessionId: found.sessionId, guardianToken: await signToken(claims, deps.key), expiresAt: found.expiresAt });
};
const unpair = (factory: DepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const auth = await requireGuardian(c, deps);
  if (!auth.ok) return auth.res;
  const row = await deps.repo.deleteGuardian(auth.station.id, auth.guardian.id);
  if (row !== null) await afterUnpair(deps, auth.station, row);
  return c.json({ ok: true as const });
};
export function guardianRoutes(factory: DepsFactory): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.get("/api/guardian/live", live(factory));
  app.delete("/api/guardian/me", unpair(factory));
  return app;
}
