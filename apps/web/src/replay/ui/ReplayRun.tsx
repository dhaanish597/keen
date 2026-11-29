import type { DemoScript } from "@keen/engine";
import { useState } from "react";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { BuryOffer } from "../../graveyard/ui/BuryOffer.tsx";
import { StationScreen } from "../../station/ui/StationScreen.tsx";
import { useReplay, type UseReplay, type UseReplayOptions } from "../useReplay.ts";
import { CallLog } from "./CallLog.tsx";
import { EnginePanel } from "./EnginePanel.tsx";
import { FamilyViewOffer } from "./FamilyViewOffer.tsx";
import { ReplayControls } from "./ReplayControls.tsx";
import { replayMessages, type CopyNote } from "./replay-announce.ts";

export type ReplayRunProps = Readonly<{ script: DemoScript; onBack: () => void; options?: UseReplayOptions }>;

type HeaderProps = Readonly<{ script: DemoScript; replay: UseReplay; copyNote: CopyNote; onCopyNote: (note: Exclude<CopyNote, null>) => void }>;
function RunHeader(props: HeaderProps) {
  const { t } = useI18n();
  const { script, replay } = props;
  const { phase } = replay;
  return (
    <div className="flex flex-col gap-3 p-4">
      <h1 className="font-heading text-3xl font-bold">{t(script.demo.titleKey)}</h1>
      <p className="text-lg text-cloak">{t("replay.model_notice")}</p>
      {phase === "local_offer" ? <p className="border-l-4 border-keen pl-3 text-lg">{t("replay.local_only")}</p> : null}
      {replay.session !== null && phase !== "ended" ? (
        <FamilyViewOffer url={replay.session.demoGuardianUrl} showPlayWithout={phase === "offer" && !replay.familyOpened} onOpen={replay.openFamilyView} onPlayWithout={replay.start} note={props.copyNote} onNote={props.onCopyNote} />
      ) : null}
      {replay.noVoice && phase !== "creating" ? <p className="text-base text-cloak">{t("replay.engine.no_voice")}</p> : null}
    </div>
  );
}

/** One run: the station on the left, and beside it (below on a phone) the call and what the engine saw. */
export function ReplayRun({ script, onBack, options }: ReplayRunProps) {
  const replay = useReplay(script, options);
  const { station, phase } = replay;
  const [copyNote, setCopyNote] = useState<CopyNote>(null);
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
      <div className="flex flex-col">
        <RunHeader script={script} replay={replay} copyNote={copyNote} onCopyNote={setCopyNote} />
        <StationScreen
          listening={station.listening}
          view={station.view}
          hasSecret={false}
          onStart={replay.start}
          onStop={replay.end}
          onDismissHangup={station.dismissHangup}
          onCloseKeen={station.closeKeen}
          announce={replayMessages({ phase, awaiting: replay.awaiting, copyNote })}
          extra={<BuryOffer callEnd={replay.callEnd} source="replay" {...(options?.fetchFn ? { fetchFn: options.fetchFn } : {})} />}
          controls={
            <ReplayControls
              phase={phase} timeline={replay.timeline} speed={replay.speed} ready={replay.ready} awaiting={replay.awaiting}
              onStart={replay.start} onPlay={replay.play} onPause={replay.pause} onSpeed={replay.setSpeed}
              onContinue={replay.continueCall} onEnd={replay.end} onAnother={onBack}
            />
          }
        />
      </div>
      <div className="flex flex-col gap-5 p-4">
        <CallLog turns={replay.turns} lang={script.lang} />
        <EnginePanel traces={replay.traces} />
      </div>
    </div>
  );
}
