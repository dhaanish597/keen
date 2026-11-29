import { useI18n } from "../../i18n/I18nProvider.tsx";
/** Shown while Keen works without the model: no session, or the last answer was lexicon-only or failed. */
export function DegradedBadge() {
  const { t } = useI18n();
  return (
    <p data-testid="degraded-badge" className="border-2 border-current px-3 py-1">
      {t("station.badge.local")}
    </p>
  );
}
