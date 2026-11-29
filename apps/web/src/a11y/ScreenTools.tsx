import { LanguageSwitch } from "../i18n/LanguageSwitch.tsx";
import { T } from "../i18n/T.tsx";
import { DEFAULT_PENDING } from "../i18n/bundle.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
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
  return (
    <aside aria-label={t("settings.tools.open")} className="screen-tools mx-auto w-full max-w-xl px-5 pb-6 pt-2">
      <details className="border-t border-current/30 pt-2">
        <summary className="flex cursor-pointer items-center font-semibold underline underline-offset-4" style={{ minHeight: 56 }}>
          {t("settings.tools.open")}
        </summary>
        <div className="flex flex-col gap-4 pt-2">
          <LanguageSwitch />
          <CalmSwitch />
          {lang !== "en" && hasPending(lang) ? <p><T k="i18n.pending_note" /></p> : null}
        </div>
      </details>
    </aside>
  );
}
