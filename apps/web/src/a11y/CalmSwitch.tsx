import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
/** Calm mode (Day Exchange) on or off in the scope of this route. State is in words as well as on the switch (R3.4). */
export function CalmSwitch() {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  return (
    <label className="flex items-center gap-3" style={{ minHeight: 56 }}>
      <input
        type="checkbox" role="switch" aria-checked={settings.calm} checked={settings.calm}
        onChange={(event) => update({ calm: event.target.checked })} className="h-6 w-6"
      />
      <span>{t("settings.calm.label")}</span>
      <span aria-hidden="true" className="ml-auto font-semibold">{t(settings.calm ? "seance.menu.calm_on" : "seance.menu.calm_off")}</span>
    </label>
  );
}
