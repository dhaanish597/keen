#!/usr/bin/env node
// Checks apps/web/dist: `_headers` carries the strict CSP and security headers (R1.1, R1.2), every
// inline script or style in the HTML has its hash there, and no hash is stale (R1.4).
//   node scripts/check-csp.mjs [dist-folder]
import { resolve } from "node:path";
import { checkCsp } from "./lib/check-csp.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const dist = resolve(process.argv[2] ?? resolve(ROOT, "apps/web/dist"));
const { errors } = checkCsp(dist);
for (const message of errors) console.error(`check-csp: ${message}`);
if (errors.length > 0) {
  console.error(`check-csp: ${errors.length} problem(s)`);
  process.exit(1);
}
console.log("check-csp: ok");
