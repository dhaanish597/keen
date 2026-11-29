import { useI18n } from "../../i18n/I18nProvider.tsx";

/**
 * "Replay: real engine, recorded call". It sits at the top of the page, outside the station, so it
 * stays visible at every stage, including while the hang-up prompt or the keen card is open
 * (replay-graveyard 2.2).
 */
export function ReplayLabel() {
  const { t } = useI18n();
  return (
    <div data-testid="replay-label" className="sticky top-0 z-50 border-b-2 border-brass bg-walnut px-4 py-2 text-bone">
      <p className="text-lg font-bold text-brass">{t("replay.label")}</p>
      <p className="text-base text-cloak">{t("replay.label.detail")}</p>
    </div>
  );
}
