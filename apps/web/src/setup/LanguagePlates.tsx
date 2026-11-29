import type { Lang } from "@keen/engine";
import { Tick } from "../art/station-pictos.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
const LANGS: readonly Lang[] = ["en", "hi", "ta"];
const GLYPH: Readonly<Record<Lang, string>> = { en: "A", hi: "अ", ta: "அ" };
/** Three big plates: a glyph and the language's own name. The chosen one is flat blue with a tick. */
export function LanguagePlates({ onChoose, label }: Readonly<{ onChoose: (lang: Lang) => void; label: string }>) {
  const { t } = useI18n();
  const { settings } = useSettings();
  return (
    <div role="group" aria-label={label} className={`grid gap-3 ${settings.calm ? "grid-cols-1" : "grid-cols-3"}`}>
      {LANGS.map((lang) => {
        const chosen = settings.lang === lang;
        return (
          <button
            key={lang}
            type="button"
            lang={lang}
            aria-pressed={chosen}
            onClick={() => onChoose(lang)}
            className={`plate relative flex items-center justify-center gap-1 px-1 py-3 ${settings.calm ? "flex-row gap-5" : "flex-col"} ${chosen ? "plate-exchange" : ""}`}
            style={{ minHeight: 112 }}
          >
            <span aria-hidden="true" data-glyph="" className="font-heading fs-48 leading-none">{GLYPH[lang]}</span>
            <span className="fs-22 font-bold leading-tight">{t(`setup.language.${lang}`)}</span>
            {chosen ? <Tick size={24} className="absolute right-2 top-2" /> : null}
          </button>
        );
      })}
    </div>
  );
}
