import type { ReactNode } from "react";
import { Family, Speaker, StagePictogram, TollTicket, stageTone } from "../../art/index.ts";
import { CallLength } from "../../art/station-pictos.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { stageSummary } from "../ui/station-announce.ts";
import { formatLength, type CallReport } from "./call-report.ts";
function Row({ icon, testId, children }: Readonly<{ icon: ReactNode; testId: string; children: ReactNode }>) {
  return (
    <div data-testid={testId} className="flex items-center gap-4">
      <span aria-hidden="true" className="flex-none">{icon}</span>
      <div className="text-[24px] font-bold leading-snug">{children}</div>
    </div>
  );
}
function familyKey(report: CallReport): string {
  if (report.joined) return "station.family.joined";
  return report.alerted ? "station.family.alerted" : "report.family.none";
}
/**
 * The toll ticket: how the call went, in four true facts and one action. It is built from a CallReport,
 * which holds no text, so nothing the caller said can appear on it.
 */
export function TollTicketCard({ report, onDone }: Readonly<{ report: CallReport; onDone: () => void }>) {
  const { t } = useI18n();
  const length = formatLength((report.endedAt ?? report.startedAt) - report.startedAt);
  return (
    <section aria-label={t("report.title")} className="flex flex-col gap-5">
      <h1 className="font-heading text-[40px] font-semibold leading-tight">{t("report.title")}</h1>
      <TollTicket tone={stageTone(report.maxStage)} holes={report.maxStage} className="flex flex-col gap-4">
        <Row testId="report-stage" icon={<StagePictogram stage={report.maxStage} size={56} />}>
          {stageSummary(t, report.maxStage)}
        </Row>
        <Row testId="report-length" icon={<CallLength size={44} />}>
          <span className="block text-[20px] font-normal">{t("report.length")}</span>
          <span className="font-mono text-[28px]">{length}</span>
        </Row>
        <Row testId="report-family" icon={<span className="text-safe"><Family size={44} /></span>}>{t(familyKey(report))}</Row>
        <Row testId="report-keen" icon={<span className="text-exchange"><Speaker size={44} /></span>}>
          {t(report.keenSpoke ? "station.cutin.spoke" : "report.keen.silent")}
        </Row>
      </TollTicket>
      <button type="button" onClick={onDone} className="btn-plate w-full" style={{ minHeight: 72 }}>
        {t("report.done")}
      </button>
    </section>
  );
}
