// Strings that were drawn in English on a Hindi or Tamil screen, kept so a11y/fallback-lang.ts can mark them lang="en" (R8.3).
const fallbacks = new Set<string>();
export function noteFallback(text: string): void {
  fallbacks.add(text);
}
export function clearFallbacks(): void {
  fallbacks.clear();
}
export function fallbackTexts(): ReadonlySet<string> {
  return fallbacks;
}
