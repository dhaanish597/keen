#!/usr/bin/env node
// Builds the web app, applies the local D1 migrations and runs `wrangler dev` on :8787, which serves
// apps/web/dist (with its _headers, so the CSP is real), /api and /ws. Playwright starts it
// (playwright.config.ts) and stops it; E2E_SKIP_BUILD=1 reuses the last build.
//   node scripts/e2e-server.mjs
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { withoutAiBinding, wranglerDevArgs } from "./lib/e2e-server.mjs";
const ROOT = resolve(import.meta.dirname, "..");
const WORKER = resolve(ROOT, "apps/worker");
const wrangler = resolve(WORKER, "node_modules/.bin/wrangler");
if (process.env.E2E_SKIP_BUILD !== "1") execFileSync("pnpm", ["--filter", "@keen/web", "run", "build"], { cwd: ROOT, stdio: "inherit" });
execFileSync(wrangler, ["d1", "migrations", "apply", "keen", "--local"], { cwd: WORKER, stdio: ["ignore", "inherit", "inherit"] });
// Same directory as wrangler.jsonc so its relative paths (main, assets, migrations) still resolve.
const E2E_CONFIG = resolve(WORKER, ".wrangler.e2e.jsonc");
writeFileSync(E2E_CONFIG, withoutAiBinding(readFileSync(resolve(WORKER, "wrangler.jsonc"), "utf8")));
const child = spawn(wrangler, [...wranglerDevArgs(), "--config", E2E_CONFIG], { cwd: WORKER, stdio: "inherit" });
const stop = () => child.kill();
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
child.on("exit", (code) => process.exit(code ?? 0));
