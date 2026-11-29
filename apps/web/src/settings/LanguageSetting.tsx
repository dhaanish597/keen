import type { Lang } from "@keen/engine";
import { useId } from "react";
import { Language } from "../art/index.ts";
import { useListening } from "../a11y/listening.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { SegmentedPlates } from "./SegmentedPlates.tsx";
import { SettingSection } from "./SettingSection.tsx";
import { useSettings } from "./SettingsProvider.tsx";

const LANGS: readonly Lang[] = ["en", "hi", "ta"];

/**
 * English, Hindi and Tamil as three plates, each named in its own script with its own `lang` (R8.1). The
 * choice is saved in the scope of the route (R8.2). While the station listens it is disabled and says why (R8.4).
 */
export function LanguageSetting() {
  const { t, lang } = useI18n();
  const { update } = useSettings();
  const locked = useListening();
  const id = useId();
  return (
    <SettingSection id={`${id}-label`} title={t("settings.lang.label")} picto={<Language size={44} />}>
      <SegmentedPlates
        name={`${id}-lang`} labelledBy={`${id}-label`} {...(locked ? { describedBy: `${id}-why` } : {})} value={lang} disabled={locked} layout="stack"
        onChange={(code) => update({ lang: code })}
        options={LANGS.map((code) => ({ value: code, label: t(`setup.language.${code}`), lang: code }))}
      />
      {locked ? <p id={`${id}-why`}>{t("settings.lang.locked")}</p> : null}
    </SettingSection>
  );
}
