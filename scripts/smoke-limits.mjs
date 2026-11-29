#!/usr/bin/env node
// Local only: checks that the 21st demo session in a day is refused. See lib/smoke-limits.mjs.
//   node scripts/smoke-limits.mjs [--base http://localhost:8787]
import { runSmokeLimits } from "./lib/smoke-limits.mjs";

process.exit(await runSmokeLimits(process.argv.slice(2), {
  fetch: globalThis.fetch,
  out: (line) => console.log(line),
  err: (line) => console.error(line),
}));
