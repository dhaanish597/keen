import { useEffect, type ReactNode } from "react";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { useSettings } from "../../settings/SettingsProvider.tsx";
import { HelpFooter } from "../../station/ui/HelpFooter.tsx";
/**
 * The page every séance screen sits in. The text plate is opaque and above the ambient layers
 * (`seance-backdrop`), so atmosphere never sits behind words. The help footer is on every state.
 */
export function SeanceFrame(props: Readonly<{ children: ReactNode; backdrop?: ReactNode; header?: ReactNode }>) {
  const { settings } = useSettings();
  const { lang } = useI18n();
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const palette = settings.calm ? "bg-paper text-ink" : "bg-bakelite text-bone";
  const plate = settings.calm ? "bg-paper text-ink" : "bg-walnut text-bone";
  return (
    <div className={`relative min-h-dvh ${palette}`} data-calm={settings.calm}>
      {props.backdrop}
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-xl flex-col gap-4 p-3 text-lg" style={{ lineHeight: 1.6 }}>
        {props.header}
        <main className={`flex flex-col gap-6 p-4 ${plate}`} data-plate="">{props.children}</main>
        <div className={`p-4 ${plate}`}><HelpFooter /></div>
      </div>
    </div>
  );
}
