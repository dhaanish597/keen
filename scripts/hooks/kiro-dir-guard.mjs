#!/usr/bin/env node
// PreToolUse hook (write and shell tools). Blocks any change that would make
// git ignore the .kiro folder, which the Kiroween rules say can disqualify
// an entry.
import { ALLOW, BLOCK, collectStrings, runGuard } from "./lib/event.mjs";

// Lines such as ".kiro", "/.kiro/", ".kiro/**", "**/.kiro", or the catch-all ".*".
const IGNORES_KIRO = /^\s*(\*\*\/)?\/?(\.kiro(\/\S*)?|\.\*)\s*$/m;
const SHELL_IGNORES_KIRO = /(\.kiro|\.\*)['"]?\s*>>?\s*\S*\.gitignore/;

function touchesGitignore(strings) {
  return strings.some((s) => /(^|\/)\.gitignore$/.test(s.trim()));
}

runGuard("kiro-dir-guard", (event) => {
  const strings = collectStrings(event.tool_input ?? {});
  const writeHit = touchesGitignore(strings) && strings.some((s) => IGNORES_KIRO.test(s));
  const shellHit = strings.some((s) => SHELL_IGNORES_KIRO.test(s));
  if (!writeHit && !shellHit) return ALLOW;
  console.error(
    "kiro-dir-guard blocked this change: it would make git ignore .kiro/. " +
      "The .kiro folder must stay committed (Kiroween rule). Ignore a narrower path instead.",
  );
  return BLOCK;
});
