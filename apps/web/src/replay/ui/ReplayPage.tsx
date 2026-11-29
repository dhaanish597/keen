// `/replay` (replay-graveyard 2): the judge path. It needs no login, setup, consent screen or microphone.
// A recorded call is fed through the real station: browser redaction, the engine, /api/analyze with a
// demo session token, and a real room that the demo family view follows in a second tab.
import type { DemoScript } from "@keen/engine";
import { useEffect, useState } from "react";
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
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-5 p-4 pb-10 text-bone">
      <header className="flex flex-col gap-2 pt-4">
        <h1 className="font-heading text-3xl font-bold leading-tight">{t("replay.title")}</h1>
        <p className="text-lg text-cloak">{t("replay.intro")}</p>
        <p className="text-lg text-cloak">{t("replay.model_notice")}</p>
      </header>
      <ScriptPicker scripts={scripts} onPick={onPick} />
    </main>
  );
}

export default function ReplayPage({ scripts = listScripts(), options }: ReplayPageProps) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState<DemoScript | null>(null);
  useEffect(() => {
    document.title = `${t("replay.title")} · Keen`;
  }, [t]);
  return (
    <div className="min-h-dvh">
      <ReplayLabel />
      {chosen === null ? (
        <Intro scripts={scripts} onPick={setChosen} />
      ) : (
        <ReplayRun key={chosen.id} script={chosen} onBack={() => setChosen(null)} {...(options ? { options } : {})} />
      )}
    </div>
  );
}
