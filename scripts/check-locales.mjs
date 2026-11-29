#!/usr/bin/env node
// Checks the locale files: identical keys and placeholders in en, hi and ta (P21), and, with
// --demo, that no model-drafted string is still pending review.
//   node scripts/check-locales.mjs [--demo]
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLocales } from "./lib/locales.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const demo = process.argv.includes("--demo");
const { errors, pending } = checkLocales(ROOT, { demo });
for (const message of errors) console.error(`check-locales: ${message}`);
if (errors.length > 0) {
  console.error(`check-locales: ${errors.length} problem(s)`);
  process.exit(1);
}
const note = pending.length > 0 ? ` (${pending.length} string(s) pending owner review)` : "";
console.log(`check-locales: ok${note}`);
