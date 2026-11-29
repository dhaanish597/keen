#!/usr/bin/env node
// Owner CLI for the Graveyard: list, approve or reject tombstones. See `pnpm graveyard` for usage.
//   pnpm graveyard list
//   pnpm graveyard approve <id>
//   pnpm graveyard reject <id> [--url http://localhost:8787]
// The token comes from the macOS Keychain (keen.GRAVEYARD_ADMIN_TOKEN) and is never printed.
import { runGraveyardAdmin } from "./lib/graveyard-admin.mjs";
import { readSecret } from "./lib/keychain.mjs";

process.exit(
  await runGraveyardAdmin({
    args: process.argv.slice(2),
    fetch: globalThis.fetch,
    readSecret,
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  }),
);
