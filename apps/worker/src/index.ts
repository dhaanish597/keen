import { createApp } from "./app.ts";
import { cleanupPendingTombstones } from "./graveyard/cleanup.ts";
import { cleanupPairingCodes, cleanupRateLimits } from "./limits/cleanup.ts";

export { SessionRoom } from "./session-room.ts";

const app = createApp();

export default {
  fetch: app.fetch,
  // Daily cron (wrangler.jsonc "triggers"): drop expired rate-limit counters and stale
  // pending tombstones (replay-graveyard R8.4) and expired pairing codes (guardian-switchboard R18.4).
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(cleanupRateLimits(env.DB, controller.scheduledTime));
    ctx.waitUntil(cleanupPendingTombstones(env.DB, controller.scheduledTime));
    ctx.waitUntil(cleanupPairingCodes(env.DB, controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
