import type { ReactNode } from "react";
import { SettingsProvider } from "./SettingsProvider.tsx";
import type { SettingsStore } from "./settings-store.ts";
import { scopeForPath } from "./scope.ts";
import { createViewerStore } from "./viewer-store.ts";
let viewerStore: SettingsStore | null = null;
function getViewerStore(): SettingsStore {
  viewerStore ??= createViewerStore(window.localStorage, window);
  return viewerStore;
}
export type ScopeProviderProps = Readonly<{
  /** The path that picks the scope; the page's own address by default. */
  pathname?: string;
  /** A store for every scope (tests, and App's `store` prop). */
  store?: SettingsStore;
  children: ReactNode;
}>;
/** Station, setup and Replay use `keen.settings`; the séance, Graveyard, /lab, Rehearsal and pair use `keen.viewer`. */
export function ScopeProvider(props: ScopeProviderProps) {
  const path = props.pathname ?? window.location.pathname;
  const store = props.store ?? (scopeForPath(path) === "viewer" ? getViewerStore() : undefined);
  return <SettingsProvider {...(store ? { store } : {})}>{props.children}</SettingsProvider>;
}
