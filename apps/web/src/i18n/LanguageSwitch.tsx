import { useId } from "react";
import type { Lang } from "@keen/engine";
import { useListening } from "../a11y/listening.ts";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { useI18n } from "./I18nProvider.tsx";
const LANGS: readonly Lang[] = ["en", "hi", "ta"];
const TARGET = { minHeight: 56 } as const;
/**
 * English, Hindi and Tamil, each named in its own script with its own `lang` (R8.1). The choice is
 * saved in the scope of the route (R8.2). While the station listens it is disabled and says why (R8.4).
 */
export function LanguageSwitch() {
  const { t, lang } = useI18n();
  const { update } = useSettings();
  const locked = useListening();
  const id = useId();
  return (
    <fieldset role="radiogroup" aria-labelledby={`${id}-label`} {...(locked ? { "aria-describedby": `${id}-why` } : {})} className="flex flex-col gap-2">
      <legend id={`${id}-label`} className="font-semibold">{t("settings.lang.label")}</legend>
      {LANGS.map((code) => (
        <label key={code} className="flex items-center gap-3" style={TARGET}>
          <input type="radio" name={`${id}-lang`} checked={lang === code} disabled={locked} onChange={() => update({ lang: code })} className="h-6 w-6" />
          <span lang={code}>{t(`setup.language.${code}`)}</span>
        </label>
      ))}
      {locked ? <p id={`${id}-why`}>{t("settings.lang.locked")}</p> : null}
    </fieldset>
  );
}
