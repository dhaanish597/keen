#!/usr/bin/env node
// P55 glyph coverage of every locale character, the 400 KB budget (D52), licences and @font-face (R10).
//   node scripts/check-fonts.mjs
import { resolve } from "node:path";
import { checkFonts } from "./lib/check-fonts.mjs";
const ROOT = resolve(import.meta.dirname, "..");
const { errors, total } = checkFonts(ROOT);
for (const message of errors) console.error(`check-fonts: ${message}`);
if (errors.length > 0) {
  console.error(`check-fonts: ${errors.length} problem(s)`);
  process.exit(1);
}
console.log(`check-fonts: ok (${total} bytes of WOFF2)`);
