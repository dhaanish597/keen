import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
/**
 * Calm mode (same bright palette, +25% text, no ambient motion) on or off in the scope of this route.
 * A real switch input drawn as a large two-state plate; the state is also said in words (R3.4).
 */
export function CalmSwitch() {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  // 20 px, and the calm +25% rule (25 px) once calm mode is on: the switch grows with the mode it controls.
  const size = settings.calm ? "text-[25px]" : "text-xl";
  return (
    <label className={`flex items-center gap-4 font-bold ${size}`} style={{ minHeight: 64 }}>
      <input
        type="checkbox" role="switch" aria-checked={settings.calm} checked={settings.calm}
        onChange={(event) => update({ calm: event.target.checked })} className="switch-plate"
      />
      <span>{t("settings.calm.label")}</span>
      <span aria-hidden="true" className="ml-auto font-bold">{t(settings.calm ? "seance.menu.calm_on" : "seance.menu.calm_off")}</span>
    </label>
  );
}
