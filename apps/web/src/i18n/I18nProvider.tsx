import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Lang } from "@keen/engine";
import { noteFallback } from "./fallbacks.ts";
import { DEFAULT_BUNDLE, DEFAULT_PENDING, defaultShowPending } from "./bundle.ts";
import type { ResolvedText } from "./resolve.ts";
import { createResolver, createT, type Bundle, type Params, type TFunction } from "./t.ts";

export type I18nValue = Readonly<{ lang: Lang; t: TFunction; tr: (key: string, params?: Params) => ResolvedText }>;

const FALLBACK_OPTIONS = { lang: "en", bundle: DEFAULT_BUNDLE, pending: DEFAULT_PENDING, showPending: true } as const;
const FALLBACK: I18nValue = { lang: "en", t: createT(FALLBACK_OPTIONS), tr: createResolver(FALLBACK_OPTIONS) };
const I18nContext = createContext<I18nValue>(FALLBACK);

export type I18nProviderProps = Readonly<{
  lang: Lang;
  children: ReactNode;
  bundle?: Bundle;
  pending?: ReadonlySet<string>;
  showPending?: boolean;
}>;

export function I18nProvider(props: I18nProviderProps) {
  const { lang, children, bundle = DEFAULT_BUNDLE, pending = DEFAULT_PENDING } = props;
  const showPending = props.showPending ?? defaultShowPending();
  const value = useMemo<I18nValue>(
    () => {
      const options = { lang, bundle, pending, showPending, onFallback: noteFallback };
      return { lang, t: createT(options), tr: createResolver(options) };
    },
    [lang, bundle, pending, showPending],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
