import { Fragment } from "react";
import { useI18n } from "./I18nProvider.tsx";
import type { Params } from "./t.ts";
/**
 * A translated string. When the chosen language has no reviewed value, the English fallback is
 * wrapped in `lang="en"` so a Hindi or Tamil screen reader does not read English in the wrong voice (R8.3).
 */
export function T(props: Readonly<{ k: string; params?: Params }>) {
  const { lang, tr } = useI18n();
  const found = tr(props.k, props.params);
  if (found.lang === lang) return <Fragment>{found.text}</Fragment>;
  return <span lang={found.lang}>{found.text}</span>;
}
