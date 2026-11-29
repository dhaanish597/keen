import { Family, Microphone } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
export type ReplayView = "station" | "family";
export type ViewToggleProps = Readonly<{ view: ReplayView; onChange: (view: ReplayView) => void }>;
const BUTTON = "btn-plate flex-1 !flex-col !gap-1 !px-2 !py-2";
/** On a phone the two panels stack, so a segmented toggle chooses one. Hidden from 1024 px up, where both show. */
export function ViewToggle({ view, onChange }: ViewToggleProps) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t("replay.view.toggle")} className="flex gap-3 lg:hidden" data-testid="view-toggle">
      <button type="button" aria-pressed={view === "station"} onClick={() => onChange("station")} className={`${BUTTON} ${view === "station" ? "" : "!bg-plate !text-ink"}`}>
        <Microphone size={32} />{t("replay.view.toggle.station")}
      </button>
      <button type="button" aria-pressed={view === "family"} onClick={() => onChange("family")} className={`${BUTTON} ${view === "family" ? "" : "!bg-plate !text-ink"}`}>
        <Family size={32} />{t("replay.view.toggle.family")}
      </button>
    </div>
  );
}
