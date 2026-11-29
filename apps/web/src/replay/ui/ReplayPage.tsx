// `/replay` (replay-graveyard 2): the judge path. It needs no login, setup, consent screen or microphone.
// A recorded call is fed through the real station: browser redaction, the engine, /api/analyze with a
// demo session token, and a real room that the demo family view follows in a second tab.
import type { DemoScript } from "@keen/engine";
import { useEffect, useState } from "react";
import { Board, Plate, lampsForStage } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { listScripts } from "../scripts.ts";
import type { UseReplayOptions } from "../useReplay.ts";
import { ReplayLabel } from "./ReplayLabel.tsx";
import { ReplayRun } from "./ReplayRun.tsx";
import { ScriptPicker } from "./ScriptPicker.tsx";

export type ReplayPageProps = Readonly<{ scripts?: readonly DemoScript[]; options?: UseReplayOptions }>;

function Intro({ scripts, onPick }: Readonly<{ scripts: readonly DemoScript[]; onPick: (script: DemoScript) => void }>) {
  const { t } = useI18n();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-4 pb-10">
      <header className="flex flex-col gap-3">
        <Plate className="flex flex-col items-center gap-4 !px-6 py-5">
          <Board lamps={lampsForStage(3, true)} cords={[3]} className="mb-3 w-full max-w-md overflow-visible" />
          <h1 className="text-center font-heading text-[40px] font-bold leading-tight">{t("replay.title")}</h1>
        </Plate>
        <p className="text-xl">{t("replay.hero.line1")}</p>
        <p className="text-xl font-bold">{t("replay.hero.line2")}</p>
        <details className="plate !p-0">
          <summary className="cursor-pointer px-4 py-3 text-xl font-bold" style={{ minHeight: 56 }}>{t("replay.privacy.more")}</summary>
          <p className="px-4 pb-4 text-lg">{t("replay.model_notice")}</p>
        </details>
      </header>
      <ScriptPicker scripts={scripts} onPick={onPick} />
    </main>
  );
}
export default function ReplayPage({ scripts = listScripts(), options }: ReplayPageProps) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState<DemoScript | null>(null);
  const [run, setRun] = useState(0);
  useEffect(() => {
    document.title = `${t("replay.title")} · Keen`;
  }, [t]);
  return (
    <div className="min-h-dvh">
      <ReplayLabel compact={chosen !== null} />
      {chosen === null ? (
        <Intro scripts={scripts} onPick={setChosen} />
      ) : (
        <ReplayRun key={`${chosen.id}:${run}`} script={chosen} onBack={() => setChosen(null)} onRestart={() => setRun((n) => n + 1)} {...(options ? { options } : {})} />
      )}
    </div>
  );
}
