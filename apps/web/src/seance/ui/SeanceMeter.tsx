import type { Stage } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
const STAGES = [1, 2, 3, 4, 5] as const;
/** Five stage lamps. Plain label first, the folklore name smaller; reached is also written as text. */
export function SeanceMeter({ stage }: Readonly<{ stage: Stage }>) {
  const { t } = useI18n();
  const announce = stage === 0 ? "" : t("seance.meter.announce", { stage, label: t(`stage.${stage}.plain`) });
  return (
    <section aria-labelledby="seance-meter-title" className="flex flex-col gap-3">
      <h2 id="seance-meter-title" className="font-heading text-xl font-semibold">{t("seance.meter.title")}</h2>
      <p className="text-lg">{stage === 0 ? t("seance.meter.none") : t("seance.meter.stage", { stage })}</p>
      <ol className="flex flex-col gap-2">
        {STAGES.map((n) => {
          const reached = stage >= n;
          return (
            <li key={n} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-reached={reached}>
              <span aria-hidden="true" data-lamp="" className={`h-5 w-5 shrink-0 rounded-full border-2 border-current ${reached ? "bg-lamp [[data-calm=true]_&]:bg-amber-deep" : "bg-transparent"}`} />
              <span className="flex flex-col">
                <span className="text-lg font-semibold">{t(`stage.${n}.plain`)}</span>
                <span className="text-sm opacity-80">{t(`stage.${n}.folklore`)}</span>
              </span>
              <span className="ml-auto text-sm opacity-80">{reached ? t("seance.meter.lamp.on") : t("seance.meter.lamp.off")}</span>
            </li>
          );
        })}
      </ol>
      <p role="status" aria-live="polite" className="sr-only">{announce}</p>
    </section>
  );
}
