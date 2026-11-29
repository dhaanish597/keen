// `/lab` (ops-hardening 11): one calm panel of real telemetry from GET /api/lab. Public: no login,
// no consent screen, no microphone. It loads once and on Refresh, and never polls. The numbers hold
// no content from any call. The dev-set evaluation figures are not here because the API does not
// expose them; this page shows telemetry only.
// Enamel Exchange: two big tiles, then the three helpers as plates joined by cords (Groq, Workers AI,
// the word list) with their share of calls and latency as bars. The exact figures stay in a table behind
// "See the table", for screen readers and for anyone who wants the numbers.
import type { Lang } from "@keen/engine";
import { useEffect } from "react";
import { useAnnounceMessages, type Message } from "../a11y/Announcer.tsx";
import { Plate } from "../art/index.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { LabDetails } from "./LabDetails.tsx";
import { LabLadder } from "./LabLadder.tsx";
import { LabTable } from "./LabTable.tsx";
import { LabTiles } from "./LabTiles.tsx";
import { labBars } from "./lab-bars.ts";
import { labView } from "./lab-view.ts";
import { useLab, type LabState } from "./useLab.ts";

const liveFetch: typeof fetch = (...args) => fetch(...args);

/** Slots: loading, then "nothing asked". The page's Announcer says each when it appears; the text below is plain. */
function labMessages(state: LabState, lang: Lang): readonly (Message | null)[] {
  const empty = state.lab !== null && labView(state.lab, lang).empty;
  return [
    state.status === "loading" ? { id: "lab:loading", say: (t) => t("lab.loading") } : null,
    empty ? { id: "lab:empty", say: (t) => t("lab.empty") } : null,
  ];
}

function Notice({ text }: Readonly<{ text: string }>) {
  return <Plate role="alert" className="py-5"><p className="font-bold">{text}</p></Plate>;
}

function Ready({ state }: Readonly<{ state: LabState & { lab: NonNullable<LabState["lab"]> } }>) {
  const { t, lang } = useI18n();
  const view = labView(state.lab, lang);
  return (
    <div className="flex flex-col gap-8" aria-busy={state.status === "loading"}>
      {state.status === "loading" ? <p>{t("lab.loading")}</p> : null}
      {view.empty ? (
        <>
          <Plate className="py-5"><p className="font-bold">{t("lab.empty")}</p></Plate>
          <LabLadder bars={null} />
        </>
      ) : (
        <>
          <LabTiles view={view} anyDegraded={state.lab.degradedResponses > 0} />
          <LabLadder bars={labBars(state.lab, view, lang)} />
          <LabDetails summary={t("lab.table.open")}><LabTable rows={view.rows} /></LabDetails>
        </>
      )}
    </div>
  );
}

function Body({ state }: Readonly<{ state: LabState }>) {
  const { t } = useI18n();
  if (state.status === "busy") return <Notice text={t("lab.busy")} />;
  if (state.status === "down") return <Notice text={t("lab.down")} />;
  if (state.lab === null) return state.status === "loading" ? <p>{t("lab.loading")}</p> : null;
  return <Ready state={{ ...state, lab: state.lab }} />;
}

export default function LabPage({ fetchFn = liveFetch }: Readonly<{ fetchFn?: typeof fetch }>) {
  const { t, lang } = useI18n();
  const { settings } = useSettings();
  const { state, refresh } = useLab(fetchFn);
  useAnnounceMessages(labMessages(state, lang));
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return (
    <div className="min-h-dvh text-ink" data-calm={settings.calm}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-12">
        <header className="flex flex-col gap-3 pt-4">
          <h1>{t("lab.title")}</h1>
          <p>{t("lab.intro")}</p>
        </header>
        <Body state={state} />
        <LabDetails summary={t("lab.more")}>
          <p>{t("lab.ladder")}</p>
          <p>{t("lab.includes")}</p>
        </LabDetails>
        <button type="button" onClick={refresh} disabled={state.status === "loading"} className="btn-plate self-start" style={{ minHeight: 64 }}>
          {t("lab.refresh")}
        </button>
      </main>
    </div>
  );
}
