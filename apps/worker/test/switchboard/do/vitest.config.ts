import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";
// Runs SessionRoom inside workerd through @cloudflare/vitest-pool-workers (D15). The bindings below
// replace any secrets from .dev.vars so these tests can never reach a real chat.
const worker = (path: string): string => decodeURIComponent(new URL(path, import.meta.url).pathname);
export default defineConfig({
  plugins: [
    cloudflareTest({
      main: worker("../../../src/index.ts"),
      remoteBindings: false, // the AI binding would otherwise open a remote connection

      wrangler: { configPath: worker("../../../wrangler.jsonc") },
      miniflare: {
        // The pool bundles an older workerd than wrangler 4.169.0, so it cannot run the date in wrangler.jsonc.
        compatibilityDate: "2026-08-01",
        bindings: {
          LINK_HMAC_KEY: "do-test-hmac-key-00000000000000",
          TELEGRAM_BOT_TOKEN: "123456:fake-test-token-not-real",
          TELEGRAM_WEBHOOK_SECRET: "do-test-webhook-secret-0000000",
        },
      },
    }),
  ],
  test: {
    include: [worker("./**/*.test.ts")],
    coverage: {
      provider: "istanbul",
      reportsDirectory: worker("../../../coverage/do"),
      // Only the files Node cannot load; everything else is measured by apps/worker/vitest.config.ts.
      include: ["src/index.ts", "src/session-room.ts", "src/room/socket-registry.ts"],
      reporter: ["text-summary", "text", "json-summary"],
      thresholds: { statements: 89, branches: 81, functions: 92, lines: 92 },
    },
  },
});
