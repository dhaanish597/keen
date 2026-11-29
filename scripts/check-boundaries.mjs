#!/usr/bin/env node
// Flags unparsed boundary reads and console calls in apps/*/src (see lib/check-boundaries.mjs).
// Exceptions live in scripts/boundaries-allow.json, each with a reason.
//   node scripts/check-boundaries.mjs
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkBoundaries } from "./lib/check-boundaries.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const allow = JSON.parse(readFileSync(resolve(ROOT, "scripts/boundaries-allow.json"), "utf8")).allow;
const { errors, allowed, stale } = checkBoundaries(ROOT, allow);
for (const entry of stale) console.warn(`check-boundaries: allowlist entry no longer matches anything: ${entry.file} ${entry.function} ${entry.rule}`);
for (const message of errors) console.error(`check-boundaries: ${message}`);
if (errors.length > 0) {
  console.error(`check-boundaries: ${errors.length} problem(s)`);
  process.exit(1);
}
console.log(`check-boundaries: ok (${allowed} allowed with a reason)`);
