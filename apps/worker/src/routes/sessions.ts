// `POST /api/sessions`: a station (live) or Replay (demo) opens a session in a room (R7).
import { SessionCreateRequestSchema } from "@keen/engine/switchboard";
import { Hono } from "hono";
import type { AppEnv } from "../app.ts";
import { log } from "../log.ts";
import type { GuardianSeed, RoomMeta } from "../room/state.ts";
import { newGuardianId, newSessionId } from "../signing/ids.ts";
import { type Role, signToken } from "../signing/tokens.ts";
import type { Deps, DepsFactory } from "../stations/deps.ts";
import { type Ctx, fail, readBody } from "../stations/http.ts";
import { admit, clientOf } from "../stations/limits.ts";
import type { GuardianRow, StationRow } from "../stations/repo.ts";
import { demoRoom, liveRoom } from "../stations/service.ts";
import { requireStation } from "./stations.ts";
const SESSION_MS = 60 * 60_000;
type Request = Readonly<{ mode: "live" | "demo"; lang: "en" | "hi" | "ta" }>;
function token(deps: Deps, claim: { sessionId: string; stationId: string | null; role: Role; gid: string | null }, expiresAt: number): Promise<string> {
  return signToken({ ...claim, exp: Math.floor(expiresAt / 1000) }, deps.key);
}
function metaOf(c: Ctx, deps: Deps, req: Request, sessionId: string, station: StationRow | null): RoomMeta {
  const now = deps.now();
  return {
    sessionId, stationId: station?.id ?? null, nickname: station?.nickname ?? "Demo", mode: req.mode, lang: req.lang,
    origin: new URL(c.req.url).origin, createdAt: now, expiresAt: now + SESSION_MS,
  };
}
async function guardiansOf(deps: Deps, stationId: string): Promise<readonly GuardianRow[]> {
  try {
    return await deps.repo.listGuardians(stationId);
  } catch {
    log({ event: "guardian_lookup_failed" }); // the call still starts; the station shows family unreachable
    return [];
  }
}
async function startLive(c: Ctx, deps: Deps, req: Request, station: StationRow): Promise<Response> {
  const sessionId = newSessionId();
  const meta = metaOf(c, deps, req, sessionId, station);
  const rows = await guardiansOf(deps, station.id);
  const seeds: GuardianSeed[] = rows.map((g) => ({ gid: g.id, kind: g.channel, chatId: g.chatId, lang: g.lang }));
  await deps.rooms.init(liveRoom(station.id), { meta, guardians: seeds });
  const stationToken = await token(deps, { sessionId, stationId: station.id, role: "station", gid: null }, meta.expiresAt);
  const guardians = rows.map((g) => ({ gid: g.id, channel: g.channel, createdAt: g.createdAt }));
  return c.json({ ok: true as const, mode: "live" as const, sessionId, expiresAt: meta.expiresAt, stationToken, guardians });
}
async function startDemo(c: Ctx, deps: Deps, req: Request): Promise<Response> {
  const sessionId = newSessionId();
  const meta = metaOf(c, deps, req, sessionId, null);
  const gid = newGuardianId();
  await deps.rooms.init(demoRoom(sessionId), { meta, guardians: [{ gid, kind: "demo", chatId: null, lang: req.lang }] });
  const stationToken = await token(deps, { sessionId, stationId: null, role: "station", gid: null }, meta.expiresAt);
  const guardianToken = await token(deps, { sessionId, stationId: null, role: "guardian", gid }, meta.expiresAt);
  const demoGuardianUrl = `${meta.origin}/seance/${sessionId}#t=${guardianToken}`;
  return c.json({ ok: true as const, mode: "demo" as const, sessionId, expiresAt: meta.expiresAt, stationToken, demoGuardianUrl });
}
const create = (factory: DepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const body = await readBody(c, SessionCreateRequestSchema);
  if (!body.ok) return body.res;
  const auth = body.data.mode === "live" ? await requireStation(c, deps) : null;
  if (auth !== null && !auth.ok) return auth.res;
  if (!(await admit(deps, "sessionsPerIpDay", await clientOf(c.req.raw, deps)))) return fail(c, 429, "api.error.rate_limited");
  return auth === null ? startDemo(c, deps, body.data) : startLive(c, deps, body.data, auth.station);
};
export function sessionRoutes(factory: DepsFactory): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.post("/api/sessions", create(factory));
  return app;
}
