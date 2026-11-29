import type { Lang } from "@keen/engine";
const SUPPORTED: readonly Lang[] = ["en", "hi", "ta"];
/** The first of the browser's languages that Keen has, otherwise English (seance-view R10.1). */
export function languageFromNavigator(languages: readonly string[]): Lang {
  for (const tag of languages) {
    const primary = tag.toLowerCase().split("-")[0];
    const found = SUPPORTED.find((lang) => lang === primary);
    if (found !== undefined) return found;
  }
  return "en";
}
