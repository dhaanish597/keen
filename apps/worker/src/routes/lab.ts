// GET /api/lab: real telemetry aggregates for the last 24 hours (requirement 9). Reads at most
// 5,000 rows, and each client may call it 60 times an hour.
import { Hono } from "hono";
import type { AppDeps } from "../ai/app-deps.ts";
import { MESSAGES } from "../ai/messages.ts";
import type { AppEnv } from "../app.ts";
import { clientKey } from "../limits/client-key.ts";
import { labCheck } from "../limits/policy.ts";
import { readRecentTelemetry, summarise } from "../telemetry/index.ts";
export function labRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.get("/api/lab", async (c) => {
    const now = deps.now();
    try {
      const client = await clientKey(c.req.header("cf-connecting-ip") ?? "unknown", c.env.LINK_HMAC_KEY ?? "");
      const [admitted] = await deps.counterStore(c.env).tryConsume([labCheck(client, now)]);
      if (admitted !== true) return c.json({ ok: false, error: MESSAGES.labBusy }, 429);
      const body = summarise(await readRecentTelemetry(c.env.DB, now), now);
      return c.json(body, 200, { "cache-control": "no-store" });
    } catch (error) {
      console.error("lab_unavailable", { route: "lab", kind: error instanceof Error ? error.name : "unknown" });
      return c.json({ ok: false, error: MESSAGES.labDown }, 503);
    }
  });
  return app;
}
