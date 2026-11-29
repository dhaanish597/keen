import { Gear, Language } from "../art/index.ts";
import { LanguageSwitch } from "../i18n/LanguageSwitch.tsx";
import { T } from "../i18n/T.tsx";
import { DEFAULT_PENDING } from "../i18n/bundle.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { CalmSwitch } from "./CalmSwitch.tsx";
function hasPending(lang: string): boolean {
  for (const entry of DEFAULT_PENDING) if (entry.startsWith(`${lang}.`)) return true;
  return false;
}
/**
 * Language and calm mode, one tap away on every key route. It sits after the screen, collapsed, so
 * the screen keeps one action. It hides at stage 4 and 5 on the station (index.css).
 */
export function ScreenTools() {
  const { t, lang } = useI18n();
  const { settings } = useSettings();
  const size = settings.calm ? "text-[25px]" : "text-xl";
  return (
    <aside aria-label={t("settings.tools.open")} className="screen-tools mx-auto w-full max-w-xl px-5 pb-6 pt-2">
      <details className="group">
        <summary className={`plate flex cursor-pointer list-none items-center gap-3 font-bold ${size} [&::-webkit-details-marker]:hidden`} style={{ minHeight: 64 }}>
          <span className="text-exchange"><Language size={44} /></span>
          <span className="text-exchange"><Gear size={30} /></span>
          <span>{t("settings.tools.open")}</span>
        </summary>
        <div className="plate mt-4 flex flex-col gap-4">
          <LanguageSwitch />
          <CalmSwitch />
          {lang !== "en" && hasPending(lang) ? <p><T k="i18n.pending_note" /></p> : null}
        </div>
      </details>
    </aside>
  );
}
