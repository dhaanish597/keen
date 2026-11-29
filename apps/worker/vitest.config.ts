import { configDefaults, defineConfig } from "vitest/config";
// Plain tests run in Node. Durable Object tests need workerd and have their own config:
// test/switchboard/do/vitest.config.ts (run with `pnpm run test:do`).
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, "test/switchboard/do/**"] },
});
