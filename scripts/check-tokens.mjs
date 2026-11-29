#!/usr/bin/env node
// Fails on a colour literal (hex, rgb, hsl, oklch) in apps/web/src outside index.css (R2.2).
//   node scripts/check-tokens.mjs
import { resolve } from "node:path";
import { checkTokens } from "./lib/check-tokens.mjs";
const ROOT = resolve(import.meta.dirname, "..");
const { errors } = checkTokens(ROOT);
for (const message of errors) console.error(`check-tokens: ${message}`);
if (errors.length > 0) {
  console.error(`check-tokens: ${errors.length} problem(s)`);
  process.exit(1);
}
console.log("check-tokens: ok");
