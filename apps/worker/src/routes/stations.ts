// Station routes: register, read, unpair a guardian, delete the station (R1, R6.1, R6.2).
import { StationCreateRequestSchema } from "@keen/engine/switchboard";
import { Hono } from "hono";
import type { AppEnv } from "../app.ts";
import { signStationCredential, verifyStationCredential } from "../signing/credentials.ts";
import { newStationId } from "../signing/ids.ts";
import type { Deps, DepsFactory } from "../stations/deps.ts";
import { type Ctx, bearer, fail, readBody } from "../stations/http.ts";
import { admit, clientOf } from "../stations/limits.ts";
import type { StationRow } from "../stations/repo.ts";
import { afterUnpair, unpairAll } from "../stations/service.ts";
export type Authed = Readonly<{ ok: true; station: StationRow } | { ok: false; res: Response }>;
/** A credential is valid only while its station row exists, so deleting the row revokes it (D25). */
export async function requireStation(c: Ctx, deps: Deps): Promise<Authed> {
  const value = bearer(c);
  const claims = value === null ? null : await verifyStationCredential(value, deps.key);
  const station = claims === null ? null : await deps.repo.getStation(claims.stationId);
  return station === null ? { ok: false, res: fail(c, 401, "api.error.unauthorized") } : { ok: true, station };
}
export function stationRoutes(factory: DepsFactory): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.post("/api/stations", async (c) => {
    const deps = factory(c.env);
    const body = await readBody(c, StationCreateRequestSchema);
    if (!body.ok) return body.res;
    if (!(await admit(deps, "stationsPerIpDay", await clientOf(c.req.raw, deps)))) return fail(c, 429, "api.error.rate_limited");
    const row: StationRow = { id: newStationId(), nickname: body.data.nickname, lang: body.data.lang, createdAt: deps.now() };
    await deps.repo.createStation(row);
    const stationCredential = await signStationCredential(row.id, deps.key);
    return c.json({ ok: true as const, stationId: row.id, stationCredential, nickname: row.nickname, lang: row.lang });
  });
  app.get("/api/stations/me", async (c) => {
    const deps = factory(c.env);
    const auth = await requireStation(c, deps);
    if (!auth.ok) return auth.res;
    const guardians = (await deps.repo.listGuardians(auth.station.id)).map((g) => ({ gid: g.id, channel: g.channel, createdAt: g.createdAt }));
    const { id, nickname, lang } = auth.station;
    return c.json({ ok: true as const, stationId: id, nickname, lang, guardians });
  });
  app.delete("/api/stations/me/guardians/:gid", async (c) => {
    const deps = factory(c.env);
    const auth = await requireStation(c, deps);
    if (!auth.ok) return auth.res;
    const row = await deps.repo.deleteGuardian(auth.station.id, c.req.param("gid"));
    if (row === null) return fail(c, 404, "api.error.not_found");
    await afterUnpair(deps, auth.station, row);
    return c.json({ ok: true as const });
  });
  app.delete("/api/stations/me", async (c) => {
    const deps = factory(c.env);
    const auth = await requireStation(c, deps);
    if (!auth.ok) return auth.res;
    const rows = await deps.repo.deleteStation(auth.station.id);
    await unpairAll(deps, auth.station, rows);
    return c.json({ ok: true as const });
  });
  return app;
}
