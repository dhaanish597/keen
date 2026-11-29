import { defineConfig } from "vitest/config";
// Property tests run hundreds of cases; under `pnpm -r test` every package runs at once, so
// the 5 s default is too tight. A slow run fails at 30 s instead of passing silently.
// Coverage (`pnpm --filter @keen/mcp run test:coverage`) uses V8 and writes to coverage/.
// Thresholds are the level reached on 29 Nov 2026, rounded down. Raise them, never lower them.
// Excluded from coverage: src/index.ts, the stdio entry. It only connects createServer() to
// stdin/stdout; test/process.test.ts runs it in a child process, which V8 coverage cannot see.
export default defineConfig({
  test: {
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/index.ts"],
      reporter: ["text-summary", "text", "json-summary"],
      thresholds: { statements: 96, branches: 87, functions: 98, lines: 97 },
    },
  },
});
