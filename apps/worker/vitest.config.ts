import { configDefaults, defineConfig } from "vitest/config";
// Plain tests run in Node. Durable Object tests need workerd and have their own config:
// test/switchboard/do/vitest.config.ts (run with `pnpm run test:do`).
// Coverage (`pnpm --filter @keen/worker run test:coverage`) runs both suites: V8 here, writing
// to coverage/, and Istanbul in the Workers pool, writing to coverage/do (V8 coverage does not
// run inside workerd). The three files below import `cloudflare:workers` or need a live
// DurableObjectState, so Node cannot load them; the Workers-pool config measures them instead:
//   src/index.ts                  Worker default export and cron handler
//   src/session-room.ts           SessionRoom Durable Object class
//   src/room/socket-registry.ts   maps hibernatable WebSockets to room state
// Thresholds are the level reached on 29 Nov 2026, rounded down. Raise them, never lower them.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "test/switchboard/do/**"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/index.ts", "src/session-room.ts", "src/room/socket-registry.ts"],
      reporter: ["text-summary", "text", "json-summary"],
      thresholds: { statements: 97, branches: 94, functions: 96, lines: 98 },
    },
  },
});
