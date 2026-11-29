import type { Lang } from "@keen/engine";
import type { Bundle, LocaleMap } from "./t.ts";

// Two locale sets share one key space: the web set and the set the Worker also uses.
// The engine folder may be absent, so the glob can be empty.
const WEB = import.meta.glob<LocaleMap>("../locales/{en,hi,ta}.json", { eager: true, import: "default" });
const ENGINE = import.meta.glob<LocaleMap>("../../../../packages/engine/locales/{en,hi,ta}.json", {
  eager: true,
  import: "default",
});
const PENDING = import.meta.glob<readonly string[]>(
  ["../locales/pending.json", "../../../../packages/engine/locales/pending.json"],
  { eager: true, import: "default" },
);

function pick(modules: Readonly<Record<string, LocaleMap>>, lang: Lang): LocaleMap {
  const path = Object.keys(modules).find((candidate) => candidate.endsWith(`/${lang}.json`));
  return (path ? modules[path] : undefined) ?? {};
}

function mergeLang(lang: Lang): LocaleMap {
  return { ...pick(ENGINE, lang), ...pick(WEB, lang) };
}

export const DEFAULT_BUNDLE: Bundle = { en: mergeLang("en"), hi: mergeLang("hi"), ta: mergeLang("ta") };
export const DEFAULT_PENDING: ReadonlySet<string> = new Set(Object.values(PENDING).flat());

/** Pending strings show in development and tests, and never in a production build unless asked. */
export function defaultShowPending(): boolean {
  return !import.meta.env.PROD || import.meta.env.VITE_SHOW_PENDING === "true";
}
