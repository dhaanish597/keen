// Helpers shared by Kiro hook scripts. Kiro passes the hook event as JSON on
// STDIN. Exit codes: 0 = allow (stdout goes to the agent's context),
// 2 = block a PreToolUse call (stderr is the reason the agent sees).
import { readFileSync } from "node:fs";

export const ALLOW = 0;
export const BLOCK = 2;

export function readEvent() {
  try {
    const raw = readFileSync(0, "utf8");
    return raw.trim().length > 0 ? JSON.parse(raw) : {};
  } catch {
    return null;
  }
}

/** Every string inside a value, depth-first. */
export function collectStrings(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => collectStrings(item, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

/**
 * Guards fail open on their own internal errors so a bug cannot block every
 * write in the session. The CI secret scan and kiro-dir check are the backstop.
 */
export function runGuard(name, guard) {
  try {
    const event = readEvent();
    if (event === null) {
      console.log(`[${name}] could not parse hook event; allowing. CI checks still apply.`);
      process.exit(ALLOW);
    }
    process.exit(guard(event));
  } catch (error) {
    console.log(`[${name}] internal error (${error.message}); allowing. CI checks still apply.`);
    process.exit(ALLOW);
  }
}
