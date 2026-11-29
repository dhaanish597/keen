import { Device } from "../../art/station-pictos.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
/** Shown while Keen works without the model: no session, or the last answer was lexicon-only or failed. */
export function DegradedBadge() {
  const { t } = useI18n();
  return (
    <p data-testid="degraded-badge" className="plate flex items-center gap-3 text-[20px] font-bold" style={{ padding: "0.5rem 1rem" }}>
      <span className="flex-none text-exchange"><Device size={32} /></span>
      {t("station.badge.local")}
    </p>
  );
}
