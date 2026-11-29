// GET /api/health: liveness plus which providers are configured. It reads `env` only. It makes no
// provider or D1 call, so it needs no rate limit and cannot be used to spend a quota (requirement 8.3).
import { Hono } from "hono";
import { GROQ_MODEL, WORKERS_AI_MODEL } from "../ai/config.ts";
import type { HealthResponse } from "../ai/engine-ai.ts";
import type { AppEnv } from "../app.ts";
export function healthRoutes(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.get("/api/health", (c) => {
    const body: HealthResponse = {
      ok: true,
      service: "keen",
      version: c.env.APP_VERSION,
      providers: {
        groq: { configured: (c.env.GROQ_API_KEY ?? "").trim() !== "", model: GROQ_MODEL },
        workersAi: { configured: c.env.AI !== undefined, model: WORKERS_AI_MODEL },
      },
    };
    return c.json(body);
  });
  return app;
}
