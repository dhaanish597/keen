import { useI18n } from "../i18n/I18nProvider.tsx";
import { DASH, type LabRow } from "./lab-view.ts";
const HEAD = "border-b-2 border-brass px-3 py-2 text-left font-bold [[data-calm=true]_&]:border-ink";
const CELL = "border-b border-cabinet px-3 py-2 align-top [[data-calm=true]_&]:border-graphite";
const COLUMNS = ["lab.col.calls", "lab.col.ok", "lab.col.retries", "lab.col.outcomes", "lab.col.p50", "lab.col.p95"] as const;
/** One row per provider. The wrapper scrolls on a 360 px phone, so the page itself never does. */
export function LabTable({ rows }: Readonly<{ rows: readonly LabRow[] }>) {
  const { t } = useI18n();
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("lab.caption")}>
      <table className="w-full border-collapse text-base">
        <caption className="pb-2 text-left text-lg font-bold">{t("lab.caption")}</caption>
        <thead>
          <tr>
            <th scope="col" className={HEAD}>{t("lab.col.provider")}</th>
            {COLUMNS.map((key) => <th key={key} scope="col" className={HEAD}>{t(key)}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.provider}>
              <th scope="row" className={`${CELL} text-left font-bold`}>{t(`lab.provider.${row.provider}`)}</th>
              <td className={CELL}>{row.calls}</td>
              <td className={CELL}>{row.okShare}</td>
              <td className={CELL}>{row.retries}</td>
              <td className={CELL}>
                {row.outcomes.length === 0 ? DASH : (
                  <ul className="flex flex-col">
                    {row.outcomes.map((o) => (
                      <li key={o.key}>{t("lab.outcome.line", { label: t(`lab.outcome.${o.key}`), count: o.count })}</li>
                    ))}
                  </ul>
                )}
              </td>
              <td className={CELL}>{row.p50}</td>
              <td className={CELL}>{row.p95}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
