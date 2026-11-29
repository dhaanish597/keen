import type { ReactNode } from "react";
import { I18nProvider } from "./i18n/I18nProvider.tsx";
import { SettingsProvider, useSettings } from "./settings/SettingsProvider.tsx";
import type { SettingsStore } from "./settings/settings-store.ts";

function Localized({ children }: Readonly<{ children: ReactNode }>) {
  const { settings } = useSettings();
  return <I18nProvider lang={settings.lang}>{children}</I18nProvider>;
}

/** Settings, then the language they choose: the context every screen needs. */
export function AppProviders(props: Readonly<{ store?: SettingsStore; children: ReactNode }>) {
  return (
    <SettingsProvider {...(props.store ? { store: props.store } : {})}>
      <Localized>{props.children}</Localized>
    </SettingsProvider>
  );
}
