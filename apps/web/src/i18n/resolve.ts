import type { Lang } from "@keen/engine";
import type { Bundle } from "./t.ts";
export type ResolvedText = Readonly<{ text: string; lang: Lang }>;
/**
 * The text for a key and the language it is really in (P51). A hi or ta value that is missing, or is
 * pending and hidden (the demo build), falls back to English with `lang: "en"`, so a screen reader
 * uses an English voice for it. A key missing even in English is shown as itself, marked English.
 */
export function resolveText(bundle: Bundle, pending: ReadonlySet<string>, lang: Lang, key: string, showPending: boolean): ResolvedText {
  const hidden = lang !== "en" && !showPending && pending.has(`${lang}.${key}`);
  const own = hidden ? undefined : bundle[lang][key];
  if (own !== undefined) return { text: own, lang };
  return { text: bundle.en[key] ?? key, lang: "en" };
}
