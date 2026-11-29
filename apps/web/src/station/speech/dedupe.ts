export interface RecentFinal {
  readonly norm: string;
  readonly at: number;
}

export interface DedupeOptions {
  readonly windowMs: number;
  readonly keep: number;
}

/** Lowercase, drop punctuation, collapse whitespace. Combining marks are kept (Hindi, Tamil). */
export function normaliseFinal(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/** True when the text repeats a recent final inside the window, or has no words at all. */
export function isDuplicateFinal(
  text: string,
  recent: readonly RecentFinal[],
  now: number,
  options: DedupeOptions,
): boolean {
  const norm = normaliseFinal(text);
  if (norm === "") return true;
  return recent.some((item) => item.norm === norm && now - item.at <= options.windowMs);
}

/** Returns a new list with the final added, trimmed to the newest `keep` entries. */
export function rememberFinal(
  recent: readonly RecentFinal[],
  text: string,
  now: number,
  options: DedupeOptions,
): readonly RecentFinal[] {
  return [...recent, { norm: normaliseFinal(text), at: now }].slice(-options.keep);
}
