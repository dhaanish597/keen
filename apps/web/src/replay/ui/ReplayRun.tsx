import type { DemoScript } from "@keen/engine";
import { useEffect, useState } from "react";
import { Plate } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { BuryOffer } from "../../graveyard/ui/BuryOffer.tsx";
import { keenCardOpen } from "../../keen/keen-flags.ts";
import { StationScreen } from "../../station/ui/StationScreen.tsx";
import { useReplay, type UseReplay, type UseReplayOptions } from "../useReplay.ts";
import { CallLog } from "./CallLog.tsx";
import { EnginePanel } from "./EnginePanel.tsx";
import { FamilyBoard } from "./FamilyBoard.tsx";
import { FamilyViewOffer } from "./FamilyViewOffer.tsx";
import { ReplayControls } from "./ReplayControls.tsx";
import { replayMessages, type CopyNote } from "./replay-announce.ts";
import { ViewToggle, type ReplayView } from "./ViewToggle.tsx";
import "./replay.css";
export type ReplayRunProps = Readonly<{ script: DemoScript; onBack: () => void; onRestart: () => void; options?: UseReplayOptions }>;
type HeaderProps = Readonly<{ script: DemoScript; replay: UseReplay; copyNote: CopyNote; onCopyNote: (note: Exclude<CopyNote, null>) => void }>;
function RunHeader(props: HeaderProps) {
  const { t } = useI18n();
  const { script, replay } = props;
  const { phase } = replay;
  return (
    <div className="flex flex-col gap-3">
      <h1 className="font-heading text-[40px] font-bold leading-tight">{t(script.demo.titleKey)}</h1>
      {phase === "local_offer" ? <Plate tone="signal" className="text-xl font-bold">{t("replay.local_only")}</Plate> : null}
      {replay.session !== null && phase !== "ended" ? (
        <FamilyViewOffer url={replay.session.demoGuardianUrl} showPlayWithout={phase === "offer" && !replay.familyOpened} compact={phase === "running"} onOpen={replay.openFamilyView} onPlayWithout={replay.start} note={props.copyNote} onNote={props.onCopyNote} />
      ) : null}
      {replay.noVoice && phase !== "creating" ? <p className="text-lg">{t("replay.engine.no_voice")}</p> : null}
    </div>
  );
}
/** Phones show one panel at a time, but both stay mounted so the station keeps announcing. */
function useView(replay: UseReplay): readonly [ReplayView, (view: ReplayView) => void] {
  const [view, setView] = useState<ReplayView>("station");
  const { station } = replay.station.view;
  const needsStation = keenCardOpen(station.keen) || station.hangupPrompt;
  useEffect(() => {
    if (needsStation) setView("station");
  }, [needsStation]);
  return [view, setView];
}
/** One run: the calm station on the left, the family's board on the right (stacked, with a toggle, on a phone). */
export function ReplayRun({ script, onBack, onRestart, options }: ReplayRunProps) {
  const { t } = useI18n();
  const replay = useReplay(script, options);
  const { station, phase } = replay;
  const { station: state } = station.view;
  const [copyNote, setCopyNote] = useState<CopyNote>(null);
  const [view, setView] = useView(replay);
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 pb-10">
      <RunHeader script={script} replay={replay} copyNote={copyNote} onCopyNote={setCopyNote} />
      <ReplayControls
        phase={phase} timeline={replay.timeline} speed={replay.speed} ready={replay.ready} awaiting={replay.awaiting}
        onStart={replay.start} onPlay={replay.play} onPause={replay.pause} onSpeed={replay.setSpeed}
        onContinue={replay.continueCall} onEnd={replay.end} onAnother={onBack} onRestart={onRestart}
      />
      <ViewToggle view={view} onChange={setView} />
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <section aria-labelledby="replay-station" className={`replay-station flex flex-col gap-3 ${view === "station" ? "" : "max-lg:hidden"}`}>
          <h2 id="replay-station" className="text-3xl font-bold">{t("replay.view.station")}</h2>
          <StationScreen
            listening={station.listening} view={station.view} hasSecret={false}
            onStart={replay.start} onStop={replay.end} onDismissHangup={station.dismissHangup} onCloseKeen={station.closeKeen}
            announce={replayMessages({ phase, awaiting: replay.awaiting, copyNote })}
            controls={<></>}
          />
        </section>
        <div className={`flex flex-col gap-6 ${view === "family" ? "" : "max-lg:hidden"}`}>
          <FamilyBoard stage={state.displayedStage} notified={state.notified} joined={state.joined} />
          <CallLog turns={replay.turns} script={script} underline={state.displayedStage >= 4} />
        </div>
      </div>
      <EnginePanel traces={replay.traces} />
      <details className="plate !p-0">
        <summary className="cursor-pointer px-4 py-3 text-xl font-bold" style={{ minHeight: 56 }}>{t("replay.privacy.more")}</summary>
        <p className="px-4 pb-4 text-lg">{t("replay.model_notice")}</p>
      </details>
      <BuryOffer callEnd={replay.callEnd} source="replay" {...(options?.fetchFn ? { fetchFn: options.fetchFn } : {})} />
    </div>
  );
}
