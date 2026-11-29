// Typed identifiers: EMAIL and UPI around each "@", then PAN and IFSC. The "@" scanner is
// hand-written so no regular expression backtracks on long input.

const EMAIL_LOCAL = /[A-Za-z0-9._%+-]/;
const UPI_LOCAL = /[A-Za-z0-9._-]/;
const DOMAIN_CHAR = /[A-Za-z0-9.-]/;
const LETTER = /[A-Za-z]/;
const MAX_HANDLE = 64;

// Fixed-length bodies, no nested quantifiers. The look-arounds make each a whole ASCII word.
const PAN = /(?<![A-Za-z0-9_])[A-Za-z]{5}[0-9]{4}[A-Za-z](?![A-Za-z0-9_])/g;
const IFSC = /(?<![A-Za-z0-9_])[A-Za-z]{4}0[A-Za-z0-9]{6}(?![A-Za-z0-9_])/g;

interface Span {
  readonly start: number;
  readonly end: number;
  readonly token: "[EMAIL]" | "[UPI]";
}

function scanLeft(text: string, from: number, floor: number, allowed: RegExp): number {
  let start = from;
  while (start > floor && allowed.test(text.charAt(start - 1))) start -= 1;
  return start;
}

function scanRight(text: string, from: number, allowed: RegExp, limit = text.length): number {
  let end = from;
  while (end < limit && allowed.test(text.charAt(end))) end += 1;
  return end;
}

function isEmailDomain(domain: string): boolean {
  const labels = domain.split(".");
  const last = labels[labels.length - 1] ?? "";
  return labels.length >= 2 && labels.every((label) => label !== "") && /^[A-Za-z]{2,}$/.test(last);
}

// The identifier around the "@" at `at`, or null. `floor` is the end of the last replaced span.
function spanAt(text: string, at: number, floor: number): Span | null {
  let domainEnd = scanRight(text, at + 1, DOMAIN_CHAR);
  while (domainEnd > at + 1 && text.charAt(domainEnd - 1) === ".") domainEnd -= 1;
  const emailStart = scanLeft(text, at, floor, EMAIL_LOCAL);
  if (emailStart < at && isEmailDomain(text.slice(at + 1, domainEnd))) {
    return { start: emailStart, end: domainEnd, token: "[EMAIL]" };
  }
  const upiStart = scanLeft(text, at, floor, UPI_LOCAL);
  const handleEnd = scanRight(text, at + 1, LETTER, Math.min(text.length, at + 1 + MAX_HANDLE));
  if (upiStart < at && handleEnd - (at + 1) >= 2) return { start: upiStart, end: handleEnd, token: "[UPI]" };
  return null;
}

function replaceAtSigns(text: string): string {
  const parts: string[] = [];
  let cursor = 0;
  for (let at = text.indexOf("@"); at !== -1; at = text.indexOf("@", at + 1)) {
    const span = spanAt(text, at, cursor);
    if (span === null) continue;
    parts.push(text.slice(cursor, span.start), span.token);
    cursor = span.end;
  }
  parts.push(text.slice(cursor));
  return parts.join("");
}

export function replaceIdentifiers(text: string): string {
  return replaceAtSigns(text).replace(PAN, "[PAN]").replace(IFSC, "[IFSC]");
}
