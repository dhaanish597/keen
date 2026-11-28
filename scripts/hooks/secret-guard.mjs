#!/usr/bin/env node
// PreToolUse hook (write and shell tools). Blocks the call when its input
// contains a secret: known key formats, or the exact value of any keen.*
// Keychain entry. Reports the kind of secret, never the value.
import { ALLOW, BLOCK, collectStrings, runGuard } from "./lib/event.mjs";
import { createSecretDetector } from "../lib/secret-patterns.mjs";

runGuard("secret-guard", (event) => {
  const findSecrets = createSecretDetector();
  const text = collectStrings(event.tool_input ?? {}).join("\n");
  const kinds = findSecrets(text);
  if (kinds.length === 0) return ALLOW;
  console.error(
    `secret-guard blocked ${event.tool_name ?? "this tool call"}: it contains ${kinds.join(", ")}. ` +
      "Secrets live in the macOS Keychain (keen.<NAME>) and reach the Worker via " +
      "`pnpm secrets:sync` / `pnpm secrets:push`. Reference the variable name instead.",
  );
  return BLOCK;
});
