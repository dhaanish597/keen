import { ENGINE_CONFIG, type ExplanationKey, type Stage } from "@keen/engine";
import { StagePictogram } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { riskBand } from "../core/risk-band.ts";
import { STAGE_PLATE } from "./stage-plate.ts";
const MAX_LINES = 3;
type Props = Readonly<{ risk: number | null; stage: Stage; explanation: readonly ExplanationKey[] }>;
/**
 * The stage plate: the stage's pictogram, number and plain label on a plate in the stage colour, with the risk
 * as a number, a band word and a bar, then the verdict's explanation keys in uncertain wording (never free text).
 */
export function RiskPanel(props: Props) {
  const { t } = useI18n();
  if (props.risk === null) return null;
  const band = riskBand(props.risk, ENGINE_CONFIG.weights);
  const { stage } = props;
  return (
    <section aria-labelledby="seance-risk-title" className={`plate flex flex-col gap-3 ${STAGE_PLATE[stage]}`} data-stage={stage}>
      <h2 id="seance-risk-title">{t("seance.explain.title")}</h2>
      <div className="flex items-center gap-4">
        <StagePictogram stage={stage} size={72} className="shrink-0 rounded-full bg-plate" />
        <div className="flex min-w-0 flex-col">
          {stage === 0 ? null : (
            <>
              <p className="text-[1.3em] font-bold leading-tight">{t("seance.meter.stage", { stage })}</p>
              <p className="font-bold">{t(`stage.${stage}.plain`)}</p>
            </>
          )}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{t("seance.risk", { risk: props.risk })}</span>
            <span className="seance-small rounded-md border-[3px] border-ink bg-plate px-2 font-bold text-ink">{t(`seance.risk.band.${band}`)}</span>
          </p>
        </div>
      </div>
      <div aria-hidden="true" data-risk-bar="" className="h-5 overflow-hidden rounded-md border-[3px] border-ink bg-plate">
        <div className={`h-full bg-signal ${props.risk > 0 ? "border-r-[3px] border-ink" : ""}`} style={{ width: `${props.risk}%` }} />
      </div>
      <ul className="flex flex-col gap-1">
        {props.explanation.slice(0, MAX_LINES).map((key) => (
          <li key={key}>{t(`seance.${key}`)}</li>
        ))}
      </ul>
    </section>
  );
}
