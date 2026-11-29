import { useId } from "react";
import { Speaker } from "../art/index.ts";
import { SoundLevelPicto } from "../art/yard-settings.tsx";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { SegmentedPlates } from "./SegmentedPlates.tsx";
import { SettingSection } from "./SettingSection.tsx";
import { useSettings } from "./SettingsProvider.tsx";
import { SoundSettingSchema, type SoundSetting as SoundValue } from "./settings-store.ts";

const OPTIONS: readonly SoundValue[] = SoundSettingSchema.options;

/** Sound: Calm, Full or Off, as three plates. It is saved in `keen.settings`, so the station and the séance share it. */
export function SoundSetting() {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  const name = useId();
  useAnnounceMessages([settings.sound === "off" ? { id: "sound:off", say: (tr) => tr("settings.sound.off_note") } : null]);
  return (
    <SettingSection id={`${name}-label`} title={t("settings.sound.label")} picto={<Speaker size={44} />}>
      <p id={`${name}-hint`}>{t("settings.sound.hint")}</p>
      <SegmentedPlates
        name={name} labelledBy={`${name}-label`} describedBy={`${name}-hint`} value={settings.sound}
        onChange={(sound) => update({ sound })}
        options={OPTIONS.map((value) => ({ value, label: t(`settings.sound.${value}`), icon: <SoundLevelPicto level={value} size={36} /> }))}
      />
      {settings.sound === "off" ? <p className="font-bold">{t("settings.sound.off_note")}</p> : null}
    </SettingSection>
  );
}
