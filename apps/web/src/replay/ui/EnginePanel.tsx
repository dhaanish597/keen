// "What the engine saw" (replay-graveyard 6): per line, the signals the engine accepted, the verdict,
// and for each model call its provider, model, latency and outcome. Every row is rendered from the
// trace objects the station produced, never from a second computation. Evidence is shown because the
// text is a synthetic script.
import { useState } from "react";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { explanationKey } from "../../graveyard/keys.ts";
import { MAX_TRACES, type AnalyzeTrace, type EngineTrace, type StepTrace } from "../trace.ts";

const DESKTOP = "(min-width: 1024px)";
const lineOf = (ids: readonly string[]): string => (ids.at(-1) ?? "").replace(/^\D+/, "");

function StepRow({ trace }: Readonly<{ trace: StepTrace }>) {
  const { t } = useI18n();
  const { verdict } = trace;
  return (
    <li data-trace="step" className="flex flex-col gap-1 border-l-4 border-brass pl-3">
      <p className="font-bold">
        {t("replay.engine.step", { line: lineOf(trace.ids), stage: verdict.stage, risk: verdict.risk })}
        <span className="ml-2 font-normal text-cloak">({t(`replay.engine.source.${trace.source}`)})</span>
      </p>
      {trace.accepted.length === 0 ? <p className="text-cloak">{t("replay.engine.no_signals")}</p> : null}
      <ul className="flex flex-col gap-1">
        {trace.accepted.map((signal) => (
          <li key={`${signal.type}-${signal.utteranceId}`}>
            <span className="font-mono">{t("replay.engine.signal", { type: signal.type, source: t(`replay.engine.from.${signal.source}`), confidence: signal.confidence.toFixed(2) })}</span>
            <span className="block text-cloak">{t("replay.engine.evidence", { evidence: signal.evidence })}</span>
          </li>
        ))}
      </ul>
      <ul className="list-disc pl-5 text-cloak">
        {verdict.explanation.map((key) => <li key={key}>{t(explanationKey(key))}</li>)}
      </ul>
    </li>
  );
}

function AnalyzeRow({ trace }: Readonly<{ trace: AnalyzeTrace }>) {
  const { t } = useI18n();
  const lexiconOnly = trace.result === "degraded" || trace.degraded === true;
  return (
    <li data-trace="analyze" data-degraded={lexiconOnly} className="border-l-4 border-keen pl-3">
      {lexiconOnly ? (
        <p>{t("replay.engine.degraded")}</p>
      ) : trace.provider === null || trace.model === null || trace.latencyMs === null ? (
        <p>{t("replay.engine.analyze.none", { outcome: t(`replay.engine.outcome.${trace.result}`) })}</p>
      ) : (
        <p className="font-mono">
          {t("replay.engine.analyze", {
            provider: t(`replay.engine.provider.${trace.provider}`), model: trace.model, latency: trace.latencyMs,
            outcome: t(`replay.engine.outcome.${trace.result}`),
          })}
        </p>
      )}
    </li>
  );
}

const openOnDesktop = (): boolean => typeof window.matchMedia === "function" && window.matchMedia(DESKTOP).matches;

export function EnginePanel({ traces }: Readonly<{ traces: readonly EngineTrace[] }>) {
  const { t } = useI18n();
  const [open] = useState(openOnDesktop);
  const rows = traces.slice(-MAX_TRACES);
  return (
    <details open={open} data-testid="engine-panel" className="border-2 border-brass p-3">
      <summary className="cursor-pointer text-xl font-bold" style={{ minHeight: 44 }}>{t("replay.engine.title")}</summary>
      {rows.length === 0 ? <p className="mt-2 text-cloak">{t("replay.engine.empty")}</p> : null}
      <ol className="mt-3 flex flex-col gap-3 text-base">
        {rows.map((trace, index) => (trace.kind === "step" ? <StepRow key={index} trace={trace} /> : <AnalyzeRow key={index} trace={trace} />))}
      </ol>
    </details>
  );
}
