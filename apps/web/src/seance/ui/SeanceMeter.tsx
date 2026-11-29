import type { Stage } from "@keen/engine";
import { Board, StagePictogram, lampsForStage } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
const STAGES = [1, 2, 3, 4, 5] as const;
/**
 * The hero of the séance: the switchboard with one lamp per stage, lit up to the stage reached, and below it
 * the five stages as a ladder. The plain label comes first, the folklore name is the smaller secondary label;
 * reached is written as text, and an unreached row is dashed and muted (its words stay for screen readers). The page's Announcer speaks stage changes.
 */
export function SeanceMeter({ stage }: Readonly<{ stage: Stage }>) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="seance-meter-title" className="plate flex flex-col gap-3">
      <h2 id="seance-meter-title">{t("seance.meter.title")}</h2>
      <Board lamps={lampsForStage(stage)} className="mx-auto w-full max-w-md" />
      {stage === 0 ? <p className="text-center text-[1.15em] font-bold">{t("seance.meter.none")}</p> : null}
      <ol className="flex flex-col gap-2">
        {STAGES.map((n) => {
          const reached = stage >= n;
          return (
            <li
              key={n} data-reached={reached}
              className={`flex items-center gap-3 rounded-lg border-[3px] px-3 py-2 ${reached ? "border-ink bg-plate" : "border-dashed border-line text-muted"}`}
            >
              <span aria-hidden="true" className="w-5 shrink-0 text-center font-mono font-bold">{n}</span>
              <StagePictogram stage={n} size={44} className="shrink-0" />
              <span className="flex min-w-0 flex-col">
                <span className="font-bold">{t(`stage.${n}.plain`)}</span>
                <span className="flex flex-wrap items-baseline gap-x-3">
                  <span className="seance-small text-muted">{t(`stage.${n}.folklore`)}</span>
                  <span className={`seance-small ${reached ? "font-bold text-ink" : "sr-only"}`}>{reached ? t("seance.meter.lamp.on") : t("seance.meter.lamp.off")}</span>
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
