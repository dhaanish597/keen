import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { DEFAULT_SETTINGS, createSettingsStore, type Settings, type SettingsStore } from "./settings-store.ts";

let browserStore: SettingsStore | null = null;
function getBrowserStore(): SettingsStore {
  browserStore ??= createSettingsStore(window.localStorage);
  return browserStore;
}

const StoreContext = createContext<SettingsStore | null>(null);

export function SettingsProvider(props: Readonly<{ store?: SettingsStore; children: ReactNode }>) {
  return <StoreContext.Provider value={props.store ?? getBrowserStore()}>{props.children}</StoreContext.Provider>;
}

export type UseSettings = Readonly<{ settings: Settings; update: SettingsStore["update"] }>;

export function useSettings(): UseSettings {
  const store = useContext(StoreContext) ?? getBrowserStore();
  const settings = useSyncExternalStore(store.subscribe, store.get, () => DEFAULT_SETTINGS);
  return { settings, update: store.update };
}
