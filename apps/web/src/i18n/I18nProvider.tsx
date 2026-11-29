import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Lang } from "@keen/engine";
import { DEFAULT_BUNDLE, DEFAULT_PENDING, defaultShowPending } from "./bundle.ts";
import { createT, type Bundle, type TFunction } from "./t.ts";

export type I18nValue = Readonly<{ lang: Lang; t: TFunction }>;

const FALLBACK: I18nValue = {
  lang: "en",
  t: createT({ lang: "en", bundle: DEFAULT_BUNDLE, pending: DEFAULT_PENDING, showPending: true }),
};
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
    () => ({ lang, t: createT({ lang, bundle, pending, showPending }) }),
    [lang, bundle, pending, showPending],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
