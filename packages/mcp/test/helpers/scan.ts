// Result scanners for P46: strings that leak a digit run or an identifier the detectors match.
import { redact } from "@keen/engine";
const HASH_KEYS = new Set(["configSha256", "dataSha256"]); // hex, so it holds digit runs by chance
const DIGIT_RUN = /(?:\p{Nd}[\s-]*){6}/u;
// A unified-diff hunk header holds only line numbers the tool computed from the lexicon file,
// but "-110,7 +110,8" reads to the detectors as a digit run. Exactly these lines are exempt
// (spec amendment to R1.8, recorded in docs/KIRO_LOG.md).
const HUNK_HEADER = /^@@ -\d+,\d+ \+\d+,\d+ @@$/;
function withoutHunkHeaders(text: string): string {
  return text.includes("\n") ? text.split("\n").filter((line) => !HUNK_HEADER.test(line)).join("\n") : text;
}
export function stringsOf(value: unknown, key = ""): string[] {
  if (HASH_KEYS.has(key)) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap((v) => stringsOf(v));
  if (value !== null && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => stringsOf(v, k));
  return [];
}
export function leaks(value: unknown): string[] {
  return stringsOf(value)
    .map(withoutHunkHeaders)
    .flatMap((s) => (DIGIT_RUN.test(s) ? ["digit-run"] : redact(s) !== s ? ["identifier"] : []));
}
