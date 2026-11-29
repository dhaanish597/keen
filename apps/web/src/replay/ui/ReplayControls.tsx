import type { Speed } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { ReplayPhase } from "../useReplay.ts";
import type { TimelineState } from "../timeline.ts";

const BUTTON =
  "border-[3px] border-current px-5 text-2xl font-bold hover:bg-cabinet/40 focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-focus-night aria-disabled:opacity-60";
const TARGET = { minHeight: 56 } as const;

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
}>;

function SpeedChoice(props: Pick<ReplayControlsProps, "speed" | "onSpeed">) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t("replay.controls.speed")} className="flex gap-2">
      {([1, 2] as const).map((speed) => (
        <button key={speed} type="button" aria-pressed={props.speed === speed} onClick={() => props.onSpeed(speed)} className={`${BUTTON} ${props.speed === speed ? "bg-cabinet/60" : ""}`} style={TARGET}>
          {t(`replay.controls.speed_${speed}`)}
        </button>
      ))}
    </div>
  );
}

function Ended(props: Pick<ReplayControlsProps, "onAnother">) {
  const { t } = useI18n();
  return (
    <section className="flex flex-col gap-3">
      <p>{t("replay.ended")}</p>
      <button type="button" onClick={props.onAnother} className={BUTTON} style={TARGET}>{t("replay.again")}</button>
    </section>
  );
}

function Awaiting(props: Pick<ReplayControlsProps, "onContinue" | "onEnd">) {
  const { t } = useI18n();
  return (
    <>
      <p>{t("replay.paused.real_call")}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={props.onContinue} className={BUTTON} style={TARGET}>{t("replay.controls.continue")}</button>
        <button type="button" onClick={props.onEnd} className={BUTTON} style={TARGET}>{t("replay.controls.end")}</button>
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
        <button type="button" onClick={props.onPause} className={BUTTON} style={TARGET}>{t("replay.controls.pause")}</button>
      ) : (
        <button type="button" onClick={onPlay} aria-disabled={onPlay === undefined ? true : undefined} className={BUTTON} style={TARGET}>
          {t("replay.controls.play")}
        </button>
      )}
      <SpeedChoice speed={props.speed} onSpeed={props.onSpeed} />
      {started ? <button type="button" onClick={props.onEnd} className={BUTTON} style={TARGET}>{t("replay.controls.end")}</button> : null}
    </div>
  );
}

/** Play, Pause, 1x and 2x (1x first), End; Continue or End after a real-call pause (replay-graveyard 3.4, 3.5). */
export function ReplayControls(props: ReplayControlsProps) {
  const { t } = useI18n();
  if (props.phase === "ended") return <Ended onAnother={props.onAnother} />;
  if (props.phase === "creating") return <p>{t("replay.creating")}</p>;
  return (
    <section aria-label={t("replay.controls.label")} className="flex flex-col gap-3">
      {props.awaiting ? <Awaiting onContinue={props.onContinue} onEnd={props.onEnd} /> : <Row {...props} />}
    </section>
  );
}
