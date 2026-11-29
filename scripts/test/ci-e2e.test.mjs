// calm-accessibility 5.3 (R12.3): the e2e job runs after the checks, installs both browsers, uses no repository secret.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
const ci = readFileSync(resolve(import.meta.dirname, "../../.github/workflows/ci.yml"), "utf8");
const job = ci.slice(ci.indexOf("\n  e2e:"));
describe("the e2e job in ci.yml", () => {
  test("needs the check job, installs Chromium and WebKit and runs pnpm test:e2e", () => {
    expect(job).toMatch(/needs: check/);
    expect(job).toMatch(/playwright install --with-deps chromium webkit/);
    expect(job).toMatch(/run: pnpm test:e2e/);
  });
  test("uses no repository secret anywhere in the workflow", () => {
    expect(ci).not.toMatch(/\$\{\{\s*secrets\./);
  });
  test("uploads the report when it fails", () => {
    expect(job).toMatch(/if: failure\(\)/);
    expect(job).toMatch(/playwright-report/);
  });
});
