#!/usr/bin/env node
// Clones the repository into a temp folder and runs install, typecheck, test and build there with no
// secrets. Writes .kiro/reports/fresh-clone-<date>.md and removes the folder. See lib/fresh-clone.mjs.
//   node scripts/fresh-clone.mjs [--source <path-or-url>] [--report <file>] [--summary]
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { runFreshClone } from "./lib/fresh-clone.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const summaryFile = process.env.GITHUB_STEP_SUMMARY;

function exec(step, env) {
  return new Promise((resolveRun) => {
    const child = spawn(step.cmd, step.args, { cwd: step.cwd ?? ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    child.stdout.on("data", (c) => chunks.push(c));
    child.stderr.on("data", (c) => chunks.push(c));
    child.on("error", (error) => resolveRun({ code: 1, output: String(error.message) }));
    child.on("close", (code) => resolveRun({ code: code ?? 1, output: Buffer.concat(chunks).toString("utf8") }));
  });
}

process.exit(await runFreshClone(process.argv.slice(2), {
  root: ROOT,
  env: process.env,
  now: () => Date.now(),
  date: () => new Date(),
  makeTempDir: async () => mkdtempSync(join(tmpdir(), "keen-fresh-")),
  removeDir: (dir) => rm(dir, { recursive: true, force: true }),
  exists: async (path) => existsSync(path),
  writeReport: async (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); },
  exec,
  summary: (text) => { if (summaryFile) appendFileSync(summaryFile, `${text}\n`); },
  out: (l) => console.log(l),
  err: (l) => console.error(l),
}));
