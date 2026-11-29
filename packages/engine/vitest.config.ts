import { defineConfig } from "vitest/config";
// Thresholds are the level reached on 29 Nov 2026, rounded down. Raise them, never lower them.
// No file is excluded from coverage.
// Coverage (`pnpm --filter @keen/engine run test:coverage`) uses V8 and writes to coverage/.
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      reporter: ["text-summary", "text", "json-summary"],
      thresholds: { statements: 99, branches: 95, functions: 100, lines: 99 },
    },
  },
});
