// `POST /api/pair`: a browser redeems a pairing code and becomes a séance guardian (R5.2, R5.4).
import { PairRequestSchema } from "@keen/engine/switchboard";
import { Hono } from "hono";
import type { AppEnv } from "../app.ts";
import { signGuardianKey } from "../signing/credentials.ts";
import { readPairingCode } from "../signing/pairing-code.ts";
import type { DepsFactory } from "../stations/deps.ts";
import { type Ctx, fail, readBody } from "../stations/http.ts";
import { admit, clientOf } from "../stations/limits.ts";
import type { RedeemResult } from "../stations/repo.ts";
import { pairGuardian } from "../stations/service.ts";
import { t } from "../telegram/strings.ts";
type Failure = Exclude<RedeemResult, "paired">;
const STATUS: Readonly<Record<Failure, 409 | 410>> = { used: 409, full: 409, expired: 410, already_paired: 409 };
const KEY_OF: Readonly<Record<Failure, "taar.telegram.used" | "taar.telegram.expired" | "taar.telegram.full">> = {
  used: "taar.telegram.used", expired: "taar.telegram.expired", full: "taar.telegram.full", already_paired: "taar.telegram.used",
};
const pair = (factory: DepsFactory) => async (c: Ctx): Promise<Response> => {
  const deps = factory(c.env);
  const body = await readBody(c, PairRequestSchema);
  if (!body.ok) return body.res;
  if (!(await admit(deps, "pairPerIpHour", await clientOf(c.req.raw, deps)))) return fail(c, 429, "api.error.rate_limited");
  const claims = await readPairingCode(body.data.code, deps.key, Math.floor(deps.now() / 1000));
  const station = claims === null ? null : await deps.repo.getStation(claims.stationId);
  const gone = (result: Failure): Response =>
    c.json({ ok: false as const, error: t("en", KEY_OF[result], { nickname: station?.nickname ?? "" }) }, STATUS[result]);
  if (claims === null || station === null) return gone("expired");
  const outcome = await pairGuardian(deps, station, claims.nonce, { channel: "seance", chatId: null, lang: body.data.lang });
  if (outcome.guardian === null) return gone(outcome.result === "paired" ? "expired" : outcome.result);
  const guardianKey = await signGuardianKey(station.id, outcome.guardian.id, deps.key);
  return c.json({ ok: true as const, gid: outcome.guardian.id, guardianKey, nickname: station.nickname, stationId: station.id });
};
export function pairRoutes(factory: DepsFactory): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.post("/api/pair", pair(factory));
  return app;
}
