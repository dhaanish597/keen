// redact() and redactWindow(): the passes of window.ts repeated until the text stops changing.
// Characters outside replaced spans are copied through unchanged, so text without PII comes
// back identical.
import { windowPass } from "./window.ts";

// A pass can expose a new identifier: "1234567ABCDE1234F" becomes "[NUM]ABCDE1234F", where the PAN
// is now a whole word. Passes repeat until nothing changes. Each changing pass swaps at least one
// original character for a token that no pattern matches again, and in practice the text
// settles within three passes; the cap only bounds the work.
const MAX_PASSES = 8;

function same(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((text, index) => text === b[index]);
}

export function redactWindow(texts: readonly string[]): readonly string[] {
  let current = texts;
  for (let i = 0; i < MAX_PASSES; i += 1) {
    const next = windowPass(current);
    if (same(next, current)) return next;
    current = next;
  }
  return current;
}

export function redact(text: string): string {
  return redactWindow([text])[0] ?? "";
}
