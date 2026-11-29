#!/usr/bin/env node
// Daily check of a deployed Keen: health, page and CSP, a demo session, three analyze calls.
// Needs no secret. In GitHub Actions it writes a job summary and masks tokens.
//   node scripts/monitor.mjs --base https://keen.keen-operator.workers.dev
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runMonitor } from "./lib/monitor.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const { AnalyzeResponseSchema, HealthResponseSchema } = await import(resolve(ROOT, "packages/engine/src/index.ts"));
const headers = readFileSync(resolve(ROOT, "apps/web/public/_headers"), "utf8");
const expectedCsp = /^\s*Content-Security-Policy:\s*(.+)$/im.exec(headers)?.[1] ?? "";
const window = JSON.parse(readFileSync(resolve(ROOT, "scripts/monitor/window.en.json"), "utf8"));
const summaryFile = process.env.GITHUB_STEP_SUMMARY;

process.exit(await runMonitor(process.argv.slice(2), {
  fetch: globalThis.fetch,
  out: (l) => console.log(l),
  err: (l) => console.error(l),
  summary: (text) => { if (summaryFile) appendFileSync(summaryFile, `${text}\n`); },
  schemas: { AnalyzeResponseSchema, HealthResponseSchema },
  window,
  expectedCsp,
  actions: process.env.GITHUB_ACTIONS === "true",
}));
