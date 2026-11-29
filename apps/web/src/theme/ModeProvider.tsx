import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
export type Mode = "night" | "day";
export type ModeValue = Readonly<{ mode: Mode; calm: boolean }>;
const ModeContext = createContext<ModeValue>({ mode: "night", calm: false });
/** Mirrors the scope's calm setting onto <html data-mode> and its language onto <html lang> (the boot script did it first). */
export function ModeProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { settings } = useSettings();
  const { lang } = useI18n();
  const mode: Mode = settings.calm ? "day" : "night";
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<ModeValue>(() => ({ mode, calm: settings.calm }), [mode, settings.calm]);
  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>;
}
export function useMode(): ModeValue {
  return useContext(ModeContext);
}
