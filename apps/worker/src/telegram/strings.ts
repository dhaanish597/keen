// `t(lang, key, params)`: the shared locale strings with named placeholders and an English
// fallback for a missing or empty string (R11.3).
import type { Lang } from "@keen/engine";
import { LOCALES } from "@keen/engine/switchboard";
import type { LocaleKey } from "@keen/engine/switchboard";
export type Params = Readonly<Record<string, string | number>>;
export function t(lang: Lang, key: LocaleKey, params: Params = {}): string {
  const own = LOCALES[lang][key];
  const template = typeof own === "string" && own.length > 0 ? own : LOCALES.en[key];
  // One pass, so a value that itself looks like "{name}" is never expanded again.
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}
