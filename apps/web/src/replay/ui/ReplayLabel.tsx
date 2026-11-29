import { Plate } from "../../art/index.ts";
import { PhoneHandset } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
export type ReplayLabelProps = Readonly<{ /** While a call runs the second line goes, so the banner stays small on a phone. */ compact?: boolean }>;
/**
 * "Replay: real engine, recorded call". A bold signal-yellow banner plate at the top of the page, outside
 * the station, so it stays visible at every stage, including while the hang-up prompt or the keen card is
 * open (replay-graveyard 2.2).
 */
export function ReplayLabel({ compact = false }: ReplayLabelProps) {
  const { t } = useI18n();
  return (
    <aside data-testid="replay-label" aria-labelledby="replay-label-text" className="sticky top-0 z-[60] bg-cream px-3 pb-2 pt-2">
      <Plate tone="signal" className="flex items-center gap-3 !py-2">
        <PhoneHandset size={36} className="shrink-0" />
        <div className="min-w-0">
          <p id="replay-label-text" className="text-xl font-extrabold leading-tight">{t("replay.label")}</p>
          {compact ? null : <p className="text-lg leading-snug">{t("replay.label.detail")}</p>}
        </div>
      </Plate>
    </aside>
  );
}
