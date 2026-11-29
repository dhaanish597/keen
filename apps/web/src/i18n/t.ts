import type { Lang } from "@keen/engine";

export type LocaleMap = Readonly<Record<string, string>>;
export type Bundle = Readonly<Record<Lang, LocaleMap>>;
export type Params = Readonly<Record<string, string | number>>;
export type TFunction = (key: string, params?: Params) => string;

export type TranslateOptions = Readonly<{
  lang: Lang;
  bundle: Bundle;
  /** Entries written `<lang>.<key>`: model-drafted strings the owner has not reviewed. */
  pending: ReadonlySet<string>;
  /** When false, a pending string is skipped and English is used (the demo build). */
  showPending: boolean;
}>;

const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** Distinct placeholder names in a template, sorted. */
export function placeholdersOf(template: string): readonly string[] {
  const names = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER)) {
    if (match[1] !== undefined) names.add(match[1]);
  }
  return [...names].sort();
}

/** Replaces `{name}` in one pass, so a value that looks like a placeholder is left alone. */
export function interpolate(template: string, params: Params = {}): string {
  return template.replace(PLACEHOLDER, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : String(value);
  });
}

function pick(options: TranslateOptions, key: string): string | undefined {
  const { lang, bundle, pending, showPending } = options;
  const hidden = lang !== "en" && !showPending && pending.has(`${lang}.${key}`);
  const own = hidden ? undefined : bundle[lang][key];
  return own ?? bundle.en[key];
}

export function createT(options: TranslateOptions): TFunction {
  return (key, params) => interpolate(pick(options, key) ?? key, params);
}
