import type { ReactNode } from "react";
import { I18nProvider } from "./i18n/I18nProvider.tsx";
import { ScopeProvider } from "./settings/ScopeProvider.tsx";
import { useSettings } from "./settings/SettingsProvider.tsx";
import type { SettingsStore } from "./settings/settings-store.ts";
import { ModeProvider } from "./theme/ModeProvider.tsx";
function Localized({ children }: Readonly<{ children: ReactNode }>) {
  const { settings } = useSettings();
  return (
    <I18nProvider lang={settings.lang}>
      <ModeProvider>{children}</ModeProvider>
    </I18nProvider>
  );
}
/** The settings scope of this route, then the language and mode it chooses: the context every screen needs. */
export function AppProviders(props: Readonly<{ store?: SettingsStore; children: ReactNode }>) {
  return (
    <ScopeProvider {...(props.store ? { store: props.store } : {})}>
      <Localized>{props.children}</Localized>
    </ScopeProvider>
  );
}
