import { Hono } from "hono";
import { resolveDeps } from "./ai/app-deps.ts";
import type { AppDeps } from "./ai/app-deps.ts";
import { analyzeRoutes } from "./routes/analyze.ts";
import { healthRoutes } from "./routes/health.ts";
import { graveyardRoutes } from "./routes/graveyard.ts";
import { guardianRoutes } from "./routes/guardian.ts";
import { labRoutes } from "./routes/lab.ts";
import { pairRoutes } from "./routes/pair.ts";
import { seanceRoutes } from "./routes/seance.ts";
import { sessionRoutes } from "./routes/sessions.ts";
import { stationRoutes } from "./routes/stations.ts";
import { telegramRoutes } from "./routes/telegram.ts";
import { wsRoutes } from "./routes/ws.ts";
import { makeGraveyardDeps } from "./graveyard/deps.ts";
import { makeDeps } from "./stations/env-deps.ts";
import { policyMiddleware } from "./policy/middleware.ts";
import { unhandled } from "./policy/unhandled.ts";

export type AppEnv = { Bindings: Env };

// Routes only. Kept free of `cloudflare:*` imports so it runs under plain Vitest.
export function createApp(overrides: Partial<AppDeps> = {}): Hono<AppEnv> {
  const deps = resolveDeps(overrides);
  const app = new Hono<AppEnv>();

  app.use("*", policyMiddleware);
  app.route("/", healthRoutes());
  app.route("/", analyzeRoutes(deps));
  app.route("/", labRoutes(deps));
  app.route("/", stationRoutes(makeDeps));
  app.route("/", pairRoutes(makeDeps));
  app.route("/", guardianRoutes(makeDeps));
  app.route("/", sessionRoutes(makeDeps));
  app.route("/", seanceRoutes(makeDeps));
  app.route("/", wsRoutes(makeDeps));
  app.route("/", telegramRoutes(makeDeps));
  app.route("/", graveyardRoutes(makeGraveyardDeps));

  app.all("/api/*", (c) => c.json({ ok: false, error: "Not found" }, 404));

  app.onError((error, c) => unhandled(error, c));
  return app;
}
