#!/usr/bin/env node
// Refuses to let `pnpm deploy` continue unless the tree is clean, on main and pushed, locales pass,
// the Worker has its secrets (names only) and no D1 migration is pending. Owner only (R8.4).
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { runPredeploy } from "./lib/predeploy.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const WORKER = resolve(ROOT, "apps/worker");
function exec(command, args) {
  // wrangler runs from the Worker package; its output is captured, never echoed.
  const isWrangler = command === "wrangler";
  const file = isWrangler ? resolve(WORKER, "node_modules/.bin/wrangler") : command;
  return new Promise((resolveRun) => {
    const child = spawn(file, args, { cwd: isWrangler ? WORKER : ROOT, stdio: ["ignore", "pipe", "ignore"] });
    let stdout = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.on("error", () => resolveRun({ code: -1, stdout: "" }));
    child.on("close", (code) => resolveRun({ code: code ?? -1, stdout }));
  });
}
process.exit(await runPredeploy({ exec, out: (l) => console.log(l), err: (l) => console.error(l) }));
