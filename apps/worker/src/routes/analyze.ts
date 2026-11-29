// POST /api/analyze: a station token, a redacted window, and typed, grounded signals back.
// The model proposes signals; the rule engine in the browser decides what they mean.
import { Hono } from "hono";
import type { AppDeps } from "../ai/app-deps.ts";
import { authenticateStation, readAnalyzeInput, redactRequest } from "../ai/analyze-input.ts";
import { runAnalyze } from "../ai/analyze-service.ts";
import { MESSAGES } from "../ai/messages.ts";
import type { AppEnv } from "../app.ts";
import { clientKey } from "../limits/client-key.ts";
export function analyzeRoutes(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.post("/api/analyze", async (c) => {
    const now = deps.now();
    const claims = await authenticateStation(c.req.header("authorization"), c.env.LINK_HMAC_KEY, now);
    if (claims === null) return c.json({ ok: false, error: MESSAGES.restart }, 401);
    const input = await readAnalyzeInput(c.req.raw, claims.sessionId);
    if (!input.ok) return c.json({ ok: false, error: input.error }, input.status);
    const client = await clientKey(c.req.header("cf-connecting-ip") ?? "unknown", c.env.LINK_HMAC_KEY);
    const outcome = await runAnalyze({
      deps,
      env: c.env,
      request: redactRequest(input.request),
      sessionId: claims.sessionId,
      client,
      now,
      waitUntil: (work) => {
        try {
          c.executionCtx.waitUntil(work);
        } catch {
          // No execution context (a plain test run): the write still runs, unawaited.
          void work;
        }
      },
    });
    return c.json(outcome.body, outcome.status);
  });
  return app;
}
