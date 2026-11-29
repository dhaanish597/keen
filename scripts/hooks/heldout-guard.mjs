#!/usr/bin/env node
// PreToolUse hook (write and shell tools). Once the corpus split exists,
// packages/corpus/data/heldout/ is read-only. Blocks writes and mutating shell
// commands aimed at it. Reading is fine.
import { ALLOW, BLOCK, runGuard } from "./lib/event.mjs";
import { heldoutViolation } from "./lib/heldout.mjs";

runGuard("heldout-guard", (event) => {
  const reason = heldoutViolation(event.tool_input);
  if (reason === undefined) return ALLOW;
  console.error(
    `heldout-guard blocked ${event.tool_name ?? "this tool call"}: ${reason}. ` +
      "packages/corpus/data/heldout/ is read-only after the split (engine-rules, structure rule 10). " +
      "Reading it is fine. If a script genuinely needs a change, edit data/all and tell the owner; " +
      "the split is never re-run.",
  );
  return BLOCK;
});
