import { defineConfig } from "vitest/config";
// Coverage (`pnpm --filter @keen/engine run test:coverage`) uses V8 and writes to coverage/.
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      reporter: ["text-summary", "text", "json-summary"],
    },
  },
});
