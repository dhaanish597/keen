import { Hono } from "hono";

export type AppEnv = { Bindings: Env };

// Routes only. Kept free of `cloudflare:*` imports so it runs under plain Vitest.
export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.get("/api/health", (c) =>
    c.json({ ok: true, service: "keen", version: c.env.APP_VERSION }),
  );

  app.all("/api/*", (c) => c.json({ ok: false, error: "Not found" }, 404));

  app.onError((error, c) => {
    console.error("unhandled error", { path: c.req.path, message: error.message });
    return c.json({ ok: false, error: "Something went wrong. Please try again." }, 500);
  });

  return app;
}
