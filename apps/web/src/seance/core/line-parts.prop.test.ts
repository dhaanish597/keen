import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { expect } from "vitest";
import { lineParts } from "./line-parts.ts";
const piece = fc.oneof(fc.string({ maxLength: 12 }), fc.constantFrom("[NUM]", "[CARD]", "[EMAIL]", "[IFSC]", "[PAN]", "[UPI]"));
const text = fc.array(piece, { maxLength: 8 }).map((a) => a.join(""));
// Display only (seance-view R5.5, P37): the tape never changes a word of the redacted line.
test.prop([text, fc.nat(60), fc.nat(60)])("P37 · R5.5 the pieces of a line join back into exactly the line", (line, a, b) => {
  const span = a < b ? { start: a, end: Math.min(b, line.length) } : undefined;
  expect(lineParts(line, span).map((p) => p.text).join("")).toBe(line);
});
test.prop([text])("P37 · R5.5 a piece is a token only when it is exactly a redaction token", (line) => {
  for (const part of lineParts(line)) if (part.token) expect(part.text).toMatch(/^\[[A-Z]+\]$/);
});
