import type { Stage } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
const LAMPS = [1, 2, 3, 4, 5] as const;
/** Five lamps and the plain label. State is text first: the lamps repeat it, never replace it. */
export function Meter({ stage }: Readonly<{ stage: Stage }>) {
  const { t } = useI18n();
  const label = t(`stage.${stage}.plain`);
  const summary = stage === 0 ? label : t("station.meter.summary", { n: stage, label });
  return (
    <section aria-label={t("station.meter.title")} className="flex flex-col gap-3">
      <ol aria-hidden="true" className="flex gap-3">
        {LAMPS.map((lamp) => (
          <li
            key={lamp}
            data-testid="lamp"
            data-lit={lamp <= stage}
            className={`size-8 rounded-full border-4 border-current ${lamp <= stage ? "bg-current" : "bg-transparent"}`}
          />
        ))}
      </ol>
      <p data-testid="meter-live" aria-live="polite" className="text-[28px] font-bold leading-snug">
        {summary}
      </p>
    </section>
  );
}
