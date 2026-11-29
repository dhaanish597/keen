// `/lab` (ops-hardening 11): one calm panel of real telemetry from GET /api/lab. Public: no login,
// no consent screen, no microphone. It loads once and on Refresh, and never polls. The numbers hold
// no content from any call. The dev-set evaluation figures are not here because the API does not
// expose them; this page shows telemetry only.
import type { Lang } from "@keen/engine";
import { useEffect } from "react";
import { useAnnounceMessages, type Message } from "../a11y/Announcer.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { LabTable } from "./LabTable.tsx";
import { labView } from "./lab-view.ts";
import { useLab, type LabState } from "./useLab.ts";
const BUTTON = "border-4 border-current px-5 text-xl font-bold focus-visible:outline-4 focus-visible:outline-offset-4 disabled:opacity-60";
const liveFetch: typeof fetch = (...args) => fetch(...args);
/** Slots: loading, then "nothing asked". The page's Announcer says each when it appears; the text below is plain. */
function labMessages(state: LabState, lang: Lang): readonly (Message | null)[] {
  const empty = state.lab !== null && labView(state.lab, lang).empty;
  return [
    state.status === "loading" ? { id: "lab:loading", say: (t) => t("lab.loading") } : null,
    empty ? { id: "lab:empty", say: (t) => t("lab.empty") } : null,
  ];
}
function Body({ state }: Readonly<{ state: LabState }>) {
  const { t, lang } = useI18n();
  if (state.status === "busy") return <p role="alert" className="border-l-4 border-current pl-4 text-lg">{t("lab.busy")}</p>;
  if (state.status === "down") return <p role="alert" className="border-l-4 border-current pl-4 text-lg">{t("lab.down")}</p>;
  const loading = state.status === "loading";
  const lab = state.lab;
  if (lab === null) return loading ? <p className="text-lg">{t("lab.loading")}</p> : null;
  const view = labView(lab, lang);
  return (
    <div className="flex flex-col gap-6" aria-busy={loading}>
      {loading ? <p className="text-lg">{t("lab.loading")}</p> : null}
      {view.empty ? <p className="text-lg">{t("lab.empty")}</p> : (
        <>
          <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-lg">
            <dt>{t("lab.total")}</dt><dd className="font-bold">{view.total}</dd>
            <dt>{t("lab.degraded")}</dt><dd className="font-bold">{view.degradedShare}</dd>
          </dl>
          <LabTable rows={view.rows} />
        </>
      )}
    </div>
  );
}
export default function LabPage({ fetchFn = liveFetch }: Readonly<{ fetchFn?: typeof fetch }>) {
  const { t, lang } = useI18n();
  const { settings } = useSettings();
  const { state, refresh } = useLab(fetchFn);
  useAnnounceMessages(labMessages(state, lang));
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const palette = settings.calm ? "bg-paper text-ink" : "bg-bakelite text-bone";
  return (
    <div className={`min-h-dvh ${palette}`} data-calm={settings.calm}>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 pb-10">
        <header className="flex flex-col gap-2 pt-4">
          <h1 className="font-heading text-3xl font-bold leading-tight">{t("lab.title")}</h1>
          <p className="text-lg">{t("lab.intro")}</p>
        </header>
        <Body state={state} />
        <div className="flex flex-col gap-3 text-lg">
          <p>{t("lab.ladder")}</p>
          <p>{t("lab.includes")}</p>
        </div>
        <div>
          <button type="button" onClick={refresh} disabled={state.status === "loading"} className={BUTTON} style={{ minHeight: 56 }}>
            {t("lab.refresh")}
          </button>
        </div>
      </main>
    </div>
  );
}
