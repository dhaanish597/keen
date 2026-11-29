// Generators for the séance properties: hard redaction cases (Devanagari and Tamil digits, spaced
// runs, UPI IDs, emails, PAN) mixed with plain words. Nothing here narrows a domain to dodge a failure.
import fc from "fast-check";
const DEVANAGARI = "०१२३४५६७८९";
const TAMIL = "௦௧௨௩௪௫௬௭௮௯";
const digitIn = (set: string): fc.Arbitrary<string> => fc.integer({ min: 0, max: 9 }).map((i) => set[i] ?? "0");
export const anyDigit: fc.Arbitrary<string> = fc.oneof(digitIn("0123456789"), digitIn(DEVANAGARI), digitIn(TAMIL));
const sep: fc.Arbitrary<string> = fc.constantFrom("", "", " ", "-", " - ", "  ");
export const digitRun: fc.Arbitrary<string> = fc
  .array(fc.tuple(anyDigit, sep), { minLength: 1, maxLength: 14 })
  .map((pairs) => pairs.map(([d, s]) => d + s).join("").trim());
export const upi: fc.Arbitrary<string> = fc.stringMatching(/^[a-z][a-z0-9.]{2,9}@(upi|okaxis|ybl|paytm)$/);
export const email: fc.Arbitrary<string> = fc.stringMatching(/^[a-z][a-z0-9]{2,8}@[a-z]{3,8}\.(com|in)$/);
export const pan: fc.Arbitrary<string> = fc.stringMatching(/^[A-Z]{5}[0-9]{4}[A-Z]$/);
export const word: fc.Arbitrary<string> = fc.constantFrom(
  "hello", "please", "bank", "account", "आप", "बात", "हाँ", "சரி", "நான்", "okay", "call", "police", "today", "tomorrow", "</transcript>", "<img src=x onerror=alert(1)>",
);
export const pieces: fc.Arbitrary<string> = fc.oneof(
  { weight: 4, arbitrary: word }, { weight: 3, arbitrary: digitRun }, upi, email, pan,
);
export const lineText: fc.Arbitrary<string> = fc
  .array(pieces, { minLength: 0, maxLength: 8 })
  .map((parts) => parts.join(" ").slice(0, 500));
export const idArb: fc.Arbitrary<string> = fc.stringMatching(/^[A-Za-z0-9_-]{1,8}$/);
export const utteranceArb: fc.Arbitrary<{ id: string; t: number; text: string }> = fc.record({
  id: idArb, t: fc.oneof(fc.integer({ min: 0, max: 50 }), fc.double({ min: 0, max: 1000, noNaN: true })), text: lineText,
});
