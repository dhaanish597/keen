import { useEffect, type ReactNode } from "react";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { useSettings } from "../../settings/SettingsProvider.tsx";
import { HelpFooter } from "../../station/ui/HelpFooter.tsx";
/**
 * The page every séance screen sits in: cream, with each section a white enamel plate of its own. Plates are
 * opaque and above the ambient layers (`seance-backdrop`), so atmosphere never sits behind words. The help
 * footer is on every state. Text sizes come from the body (20 px, 25 px in calm mode).
 */
export function SeanceFrame(props: Readonly<{ children: ReactNode; backdrop?: ReactNode; header?: ReactNode }>) {
  const { settings } = useSettings();
  const { lang } = useI18n();
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return (
    <div className="relative min-h-dvh bg-cream text-ink" data-calm={settings.calm}>
      {props.backdrop}
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 p-3 sm:p-5">
        {props.header}
        <main className="flex flex-col gap-4" data-plate="">{props.children}</main>
        <HelpFooter />
      </div>
    </div>
  );
}
