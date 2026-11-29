// Replaces the family's secret word with a constant token before any other processing, so the
// word cannot reach the model, a séance or a log (the-keen 6.3, P36).

export const MASK_TOKEN = "[WORD]";

const WORD_CHAR = "\\p{L}\\p{M}\\p{N}";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/** Words of the secret match whole words only, with any spacing between them. */
function patternFor(word: string): RegExp | null {
  const parts = word.normalize("NFC").trim().split(/\s+/u).filter((part) => part !== "");
  if (parts.length === 0) return null;
  const body = parts.map(escapeRegExp).join("\\s+");
  return new RegExp(`(?<![${WORD_CHAR}])${body}(?![${WORD_CHAR}])`, "giu");
}

/**
 * Replaces every whole-word, case-insensitive occurrence of `word` with `[WORD]`. A whole word is
 * bounded by characters that are not letters, marks or digits, so the word inside a longer word
 * stays. Both sides are compared in NFC. Text with no match is returned exactly as given.
 */
export function maskSecretWord(text: string, word: string | null): string {
  if (word === null) return text;
  const pattern = patternFor(word);
  if (pattern === null) return text;
  const normalised = text.normalize("NFC");
  return pattern.test(normalised) ? normalised.replace(pattern, MASK_TOKEN) : text;
}
