#!/usr/bin/env node
// Fails if any pending (unreviewed) Hindi or Tamil value appears in apps/web/dist (R9.2).
//   node scripts/check-dist-pending.mjs
import { resolve } from "node:path";
import { checkDistPending } from "./lib/check-dist-pending.mjs";
const ROOT = resolve(import.meta.dirname, "..");
const { errors } = checkDistPending(ROOT);
for (const message of errors) console.error(`check-dist-pending: ${message}`);
if (errors.length > 0) {
  console.error(`check-dist-pending: ${errors.length} problem(s)`);
  process.exit(1);
}
console.log("check-dist-pending: ok");
