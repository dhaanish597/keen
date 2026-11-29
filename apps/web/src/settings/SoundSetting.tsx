import { useId } from "react";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "./SettingsProvider.tsx";
import { SoundSettingSchema, type SoundSetting as SoundValue } from "./settings-store.ts";
const OPTIONS: readonly SoundValue[] = SoundSettingSchema.options;
/** Sound: Calm, Full or Off. It is saved in `keen.settings`, so the station and the séance share it. */
export function SoundSetting() {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  const name = useId();
  useAnnounceMessages([settings.sound === "off" ? { id: "sound:off", say: (tr) => tr("settings.sound.off_note") } : null]);
  return (
    <fieldset className="flex flex-col gap-2" role="radiogroup" aria-labelledby={`${name}-label`} aria-describedby={`${name}-hint`}>
      <legend id={`${name}-label`} className="font-semibold">{t("settings.sound.label")}</legend>
      <p id={`${name}-hint`} className="opacity-80">{t("settings.sound.hint")}</p>
      {OPTIONS.map((option) => (
        <label key={option} className="flex items-center gap-3" style={{ minHeight: 56 }}>
          <input
            type="radio" name={name} value={option} checked={settings.sound === option}
            onChange={() => update({ sound: option })} className="h-6 w-6"
          />
          <span>{t(`settings.sound.${option}`)}</span>
        </label>
      ))}
      {settings.sound === "off" ? <p>{t("settings.sound.off_note")}</p> : null}
    </fieldset>
  );
}
