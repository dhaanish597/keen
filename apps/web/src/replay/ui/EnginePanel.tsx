// "What the engine saw" (replay-graveyard 6): the signals the engine accepted, as one pictogram chip per
// step with a big count, the last model call on a small plate, and per line the verdict and each model
// call in a details. Every row is rendered from the trace objects the station produced, never from a
// second computation. Evidence is shown because the text is a synthetic script.
import { STAGE_OF, type Stage } from "@keen/engine";
import { Plate, StagePictogram } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { explanationKey } from "../../graveyard/keys.ts";
import { MAX_TRACES, type AnalyzeTrace, type EngineTrace, type StepTrace } from "../trace.ts";
const STAGES = [1, 2, 3, 4, 5] as const;
const lineOf = (ids: readonly string[]): string => (ids.at(-1) ?? "").replace(/^\D+/, "");
/** Accepted signals per step (1 to 5), each utterance's signal of a type counted once. */
export function signalCounts(traces: readonly EngineTrace[]): Readonly<Record<Stage, number>> {
  const seen = new Set<string>();
  const counts: Record<Stage, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const trace of traces) {
    if (trace.kind !== "step") continue;
    for (const signal of trace.accepted) {
      const key = `${signal.type}:${signal.utteranceId}`;
      const stage = STAGE_OF[signal.type];
      if (stage === 0 || seen.has(key)) continue;
      seen.add(key);
      counts[stage] += 1;
    }
  }
  return counts;
}
function Chips({ traces }: Readonly<{ traces: readonly EngineTrace[] }>) {
  const { t } = useI18n();
  const counts = signalCounts(traces);
  return (
    <ul className="grid grid-cols-5 gap-2 sm:gap-3" data-testid="engine-chips">
      {STAGES.map((stage) => (
        <li key={stage} data-chip={stage} data-count={counts[stage]} className={`plate flex flex-col items-center gap-1 !px-1 !py-2 ${counts[stage] === 0 ? "opacity-60" : ""}`}>
          <StagePictogram stage={stage} size={44} className="max-w-full shrink-0" />
          <span className="text-3xl font-extrabold tabular-nums">{counts[stage]}</span>
          <span className="sr-only">{t(`stage.${stage}.plain`)}</span>
        </li>
      ))}
    </ul>
  );
}
function LastCall({ traces }: Readonly<{ traces: readonly EngineTrace[] }>) {
  const { t } = useI18n();
  const last = traces.findLast((trace): trace is AnalyzeTrace => trace.kind === "analyze");
  if (last === undefined) return null;
  const lexiconOnly = last.result === "degraded" || last.degraded === true;
  const named = !lexiconOnly && last.provider !== null && last.latencyMs !== null;
  const words = named
    ? t("replay.engine.plate", { provider: t(`replay.engine.provider.${last.provider ?? "lexicon"}`), latency: last.latencyMs ?? 0 })
    : t(lexiconOnly ? "replay.engine.outcome.degraded" : `replay.engine.outcome.${last.result}`);
  return <Plate className="w-fit !px-6 !py-2 font-mono text-lg font-bold" data-testid="engine-last-call">{words}</Plate>;
}
function StepRow({ trace }: Readonly<{ trace: StepTrace }>) {
  const { t } = useI18n();
  const { verdict } = trace;
  return (
    <li data-trace="step" className="flex flex-col gap-1 border-l-4 border-ink pl-3">
      <p className="font-bold">
        {t("replay.engine.step", { line: lineOf(trace.ids), stage: verdict.stage, risk: verdict.risk })}
        <span className="ml-2 font-normal">({t(`replay.engine.source.${trace.source}`)})</span>
      </p>
      {trace.accepted.length === 0 ? <p>{t("replay.engine.no_signals")}</p> : null}
      <ul className="flex flex-col gap-1">
        {trace.accepted.map((signal) => (
          <li key={`${signal.type}-${signal.utteranceId}`}>
            <span className="font-mono text-base">{t("replay.engine.signal", { type: signal.type, source: t(`replay.engine.from.${signal.source}`), confidence: signal.confidence.toFixed(2) })}</span>
            <span className="block">{t("replay.engine.evidence", { evidence: signal.evidence })}</span>
          </li>
        ))}
      </ul>
      <ul className="list-disc pl-5">
        {verdict.explanation.map((key) => <li key={key}>{t(explanationKey(key))}</li>)}
      </ul>
    </li>
  );
}
function AnalyzeRow({ trace }: Readonly<{ trace: AnalyzeTrace }>) {
  const { t } = useI18n();
  const lexiconOnly = trace.result === "degraded" || trace.degraded === true;
  return (
    <li data-trace="analyze" data-degraded={lexiconOnly} className="border-l-4 border-exchange pl-3">
      {lexiconOnly ? (
        <p>{t("replay.engine.degraded")}</p>
      ) : trace.provider === null || trace.model === null || trace.latencyMs === null ? (
        <p>{t("replay.engine.analyze.none", { outcome: t(`replay.engine.outcome.${trace.result}`) })}</p>
      ) : (
        <p className="font-mono text-base">
          {t("replay.engine.analyze", {
            provider: t(`replay.engine.provider.${trace.provider}`), model: trace.model, latency: trace.latencyMs,
            outcome: t(`replay.engine.outcome.${trace.result}`),
          })}
        </p>
      )}
    </li>
  );
}
export function EnginePanel({ traces }: Readonly<{ traces: readonly EngineTrace[] }>) {
  const { t } = useI18n();
  const rows = traces.slice(-MAX_TRACES);
  return (
    <section aria-labelledby="replay-engine" className="flex flex-col gap-3">
      <h2 id="replay-engine" className="font-heading text-3xl font-bold">{t("replay.engine.title")}</h2>
      <Chips traces={traces} />
      <LastCall traces={traces} />
      <details data-testid="engine-panel" className="plate !p-0">
        <summary className="cursor-pointer px-4 py-3 text-xl font-bold" style={{ minHeight: 56 }}>{t("replay.engine.more")}</summary>
        <div className="px-4 pb-4 text-lg">
          {rows.length === 0 ? <p>{t("replay.engine.empty")}</p> : null}
          <ol className="mt-3 flex flex-col gap-3">
            {rows.map((trace, index) => (trace.kind === "step" ? <StepRow key={index} trace={trace} /> : <AnalyzeRow key={index} trace={trace} />))}
          </ol>
        </div>
      </details>
    </section>
  );
}
