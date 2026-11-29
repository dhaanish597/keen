import type { Speed } from "@keen/engine";
import { PauseIcon, PlayIcon, RestartIcon, StopIcon } from "../../art/replay-controls.tsx";
import { Plate } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { ReplayPhase } from "../useReplay.ts";
import type { TimelineState } from "../timeline.ts";
const PRIMARY = "btn-plate !gap-2 !px-4";
const SECOND = "btn-plate !gap-2 !bg-plate !px-4 !text-ink";
const TARGET = { minHeight: 64 } as const;
/** Plain text: the run's Announcer says each note once when it appears (replay-announce.ts). */
export type ReplayControlsProps = Readonly<{
  phase: ReplayPhase;
  timeline: TimelineState | null;
  speed: Speed;
  ready: boolean;
  awaiting: boolean;
  onStart: () => void;
  onPlay: () => void;
  onPause: () => void;
  onSpeed: (speed: Speed) => void;
  onContinue: () => void;
  onEnd: () => void;
  onAnother: () => void;
  onRestart: () => void;
}>;
function SpeedChoice(props: Pick<ReplayControlsProps, "speed" | "onSpeed">) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t("replay.controls.speed")} className="flex gap-2">
      {([1, 2] as const).map((speed) => (
        <button key={speed} type="button" aria-pressed={props.speed === speed} onClick={() => props.onSpeed(speed)} className={`${props.speed === speed ? PRIMARY : SECOND} !min-w-16`} style={TARGET}>
          {t(`replay.controls.speed_${speed}`)}
        </button>
      ))}
    </div>
  );
}
function Ended(props: Pick<ReplayControlsProps, "onAnother" | "onRestart">) {
  const { t } = useI18n();
  return (
    <section className="flex flex-col gap-3">
      <p className="text-xl font-bold">{t("replay.ended")}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={props.onRestart} className={PRIMARY} style={TARGET}><RestartIcon />{t("replay.restart")}</button>
        <button type="button" onClick={props.onAnother} className={SECOND} style={TARGET}>{t("replay.again")}</button>
      </div>
    </section>
  );
}
function Awaiting(props: Pick<ReplayControlsProps, "onContinue" | "onEnd">) {
  const { t } = useI18n();
  return (
    <>
      <p className="text-xl font-bold">{t("replay.paused.real_call")}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={props.onContinue} className={PRIMARY} style={TARGET}><PlayIcon />{t("replay.controls.continue")}</button>
        <button type="button" onClick={props.onEnd} className={SECOND} style={TARGET}><StopIcon />{t("replay.controls.end")}</button>
      </div>
    </>
  );
}
function Row(props: ReplayControlsProps) {
  const { t } = useI18n();
  const started = props.phase === "running";
  const canStart = props.ready || props.phase === "local_offer";
  const onPlay = started ? props.onPlay : canStart ? props.onStart : undefined;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {started && props.timeline?.playing === true ? (
        <button type="button" onClick={props.onPause} className={PRIMARY} style={TARGET}><PauseIcon />{t("replay.controls.pause")}</button>
      ) : (
        <button type="button" onClick={onPlay} aria-disabled={onPlay === undefined ? true : undefined} className={PRIMARY} style={TARGET}>
          <PlayIcon />{t("replay.controls.play")}
        </button>
      )}
      {started ? <button type="button" onClick={props.onEnd} className={SECOND} style={TARGET}><StopIcon />{t("replay.controls.end")}</button> : null}
      <SpeedChoice speed={props.speed} onSpeed={props.onSpeed} />
    </div>
  );
}
/** Play, Pause, 1x and 2x (1x first), End; Continue or End after a real-call pause (replay-graveyard 3.4, 3.5). */
export function ReplayControls(props: ReplayControlsProps) {
  const { t } = useI18n();
  if (props.phase === "ended") return <Plate><Ended onAnother={props.onAnother} onRestart={props.onRestart} /></Plate>;
  if (props.phase === "creating") return <Plate><p className="text-xl font-bold">{t("replay.creating")}</p></Plate>;
  return (
    <Plate className="!px-5">
      <section aria-label={t("replay.controls.label")} className="flex flex-col gap-3">
        {props.awaiting ? <Awaiting onContinue={props.onContinue} onEnd={props.onEnd} /> : <Row {...props} />}
      </section>
    </Plate>
  );
}
