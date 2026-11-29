// Strings shared by the web app and the Worker (D15): stage labels, taar text, API errors.
// English is the source of truth. Hindi and Tamil drafts stay in `pending.json` until the
// owner, a fluent speaker, reviews them.
import type { Lang } from "../api.ts";
import en from "../../locales/en.json" with { type: "json" };
import hi from "../../locales/hi.json" with { type: "json" };
import pending from "../../locales/pending.json" with { type: "json" };
import ta from "../../locales/ta.json" with { type: "json" };
export type LocaleKey = keyof typeof en;
export type LocaleTable = Readonly<Record<LocaleKey, string>>;
export const LOCALES: Readonly<Record<Lang, LocaleTable>> = { en, hi, ta };
export const REQUIRED_KEYS: readonly LocaleKey[] = Object.keys(en) as LocaleKey[];
const forLang = (lang: "hi" | "ta"): readonly string[] =>
  pending.filter((entry) => entry.startsWith(`${lang}.`)).map((entry) => entry.slice(lang.length + 1));
/** Keys whose Hindi or Tamil text is still a model draft. `pending.json` holds "<lang>.<key>". */
export const PENDING_REVIEW: Readonly<{ hi: readonly string[]; ta: readonly string[] }> = {
  hi: forLang("hi"),
  ta: forLang("ta"),
};
