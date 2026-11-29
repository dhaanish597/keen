import { createApp } from "./app.ts";
import { cleanupRateLimits } from "./limits/cleanup.ts";

export { SessionRoom } from "./session-room.ts";

const app = createApp();

export default {
  fetch: app.fetch,
  // Daily cron (wrangler.jsonc "triggers"): drop expired rate-limit counters.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(cleanupRateLimits(env.DB, controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
