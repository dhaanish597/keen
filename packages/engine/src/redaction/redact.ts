// redact(): typed identifiers first, then digit runs. Characters outside replaced spans are
// copied through unchanged, so text without PII comes back identical.
import { REDACTION_CONFIG } from "./config.ts";
import { replaceIdentifiers } from "./identifiers.ts";
import { classifyRun, groupRuns } from "./runs.ts";
import { scanUnits } from "./units.ts";

// A pass can expose a new identifier: "1234567ABCDE1234F" becomes "[NUM]ABCDE1234F", where the PAN
// is now a whole word. Passes repeat until the text stops changing. Each changing pass swaps at
// least one original character for a token that no pattern matches again, and in practice
// the text settles within three passes; the cap only bounds the work.
const MAX_PASSES = 8;

function replaceRuns(text: string): string {
  const parts: string[] = [];
  let cursor = 0;
  for (const run of groupRuns(text, scanUnits(text, REDACTION_CONFIG))) {
    const token = classifyRun(run, REDACTION_CONFIG);
    if (token === null) continue;
    parts.push(text.slice(cursor, run.start), token);
    cursor = run.end;
  }
  parts.push(text.slice(cursor));
  return parts.join("");
}

function pass(text: string): string {
  return replaceRuns(replaceIdentifiers(text));
}

export function redact(text: string): string {
  let current = text;
  for (let i = 0; i < MAX_PASSES; i += 1) {
    const next = pass(current);
    if (next === current) return next;
    current = next;
  }
  return current;
}
