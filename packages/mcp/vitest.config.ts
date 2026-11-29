import { defineConfig } from "vitest/config";

// Property tests run hundreds of cases; under `pnpm -r test` every package runs at once, so
// the 5 s default is too tight. A slow run fails at 30 s instead of passing silently.
export default defineConfig({
  test: { testTimeout: 30_000 },
});
