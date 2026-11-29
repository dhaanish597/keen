import { ENGINE_CONFIG, type ExplanationKey } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { riskBand } from "../core/risk-band.ts";
const MAX_LINES = 3;
/** Risk as text with a band word, and the verdict's explanation keys in uncertain wording (never free text). */
export function RiskPanel(props: Readonly<{ risk: number | null; explanation: readonly ExplanationKey[] }>) {
  const { t } = useI18n();
  if (props.risk === null) return null;
  const band = riskBand(props.risk, ENGINE_CONFIG.weights);
  return (
    <section aria-labelledby="seance-risk-title" className="flex flex-col gap-2">
      <h2 id="seance-risk-title" className="font-heading text-xl font-semibold">{t("seance.explain.title")}</h2>
      <p className="text-lg">
        <span>{t("seance.risk", { risk: props.risk })}</span>
        <span className="ml-3 border-2 border-current px-2 py-0.5 text-base font-semibold">{t(`seance.risk.band.${band}`)}</span>
      </p>
      <ul className="flex list-disc flex-col gap-1 pl-6 text-lg">
        {props.explanation.slice(0, MAX_LINES).map((key) => (
          <li key={key}>{t(`seance.${key}`)}</li>
        ))}
      </ul>
    </section>
  );
}
