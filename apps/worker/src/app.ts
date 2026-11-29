import { Hono } from "hono";
import { resolveDeps } from "./ai/app-deps.ts";
import type { AppDeps } from "./ai/app-deps.ts";
import { analyzeRoutes } from "./routes/analyze.ts";
import { healthRoutes } from "./routes/health.ts";
import { labRoutes } from "./routes/lab.ts";

export type AppEnv = { Bindings: Env };

// Routes only. Kept free of `cloudflare:*` imports so it runs under plain Vitest.
export function createApp(overrides: Partial<AppDeps> = {}): Hono<AppEnv> {
  const deps = resolveDeps(overrides);
  const app = new Hono<AppEnv>();

  app.route("/", healthRoutes());
  app.route("/", analyzeRoutes(deps));
  app.route("/", labRoutes(deps));

  app.all("/api/*", (c) => c.json({ ok: false, error: "Not found" }, 404));

  app.onError((error, c) => {
    console.error("unhandled error", { path: c.req.path, message: error.message });
    return c.json({ ok: false, error: "Something went wrong. Please try again." }, 500);
  });

  return app;
}
