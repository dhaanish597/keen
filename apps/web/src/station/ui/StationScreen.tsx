import type { ReactNode } from "react";
import { useAnnounceMessages, type Message } from "../../a11y/Announcer.tsx";
import { keenCardOpen } from "../../keen/keen-flags.ts";
import { StationKeen } from "../../keen/StationKeen.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { StationViewState } from "../station-controller.ts";
import type { StationView } from "../runtime.ts";
import { FamilyPlates } from "./FamilyPlates.tsx";
import { HangupPrompt } from "./HangupPrompt.tsx";
import { DegradedBadge } from "./DegradedBadge.tsx";
import { Meter } from "./Meter.tsx";
import { RiteCard } from "./RiteCard.tsx";
import { ReplayLink, SettingsLink, StationControls, StationHero, ListeningStatus } from "./StationControls.tsx";
import { isPressure } from "./escalation.ts";
import { StationFrame } from "./StationFrame.tsx";
import { SECRET_UNREADABLE_KEY, WAKE_LOCK_KEY, noteSpecs, stationMessages } from "./station-announce.ts";
export type StationScreenProps = Readonly<{
  listening: StationViewState;
  view: StationView;
  /** The family set a secret word (never the word itself). */
  hasSecret: boolean;
  onStart: () => void;
  onStop: () => void;
  onDismissHangup: () => void;
  onCloseKeen: () => void;
  /** Replay: its own controls take the place of Start and Stop listening and of the settings link. */
  controls?: ReactNode;
  /** Shown under the controls: the offer to bury a script once a call is over. */
  extra?: ReactNode;
  /** More things for the screen's one Announcer to say (Replay's notes), after the station's own slots. */
  announce?: readonly (Message | null)[];
}>;
/** Plain text: the screen's Announcer says each note once when it appears. The wake-lock note is KeepAwake, below Stop. */
function Notes({ listening }: Readonly<{ listening: StationViewState }>) {
  const { t } = useI18n();
  const specs = noteSpecs(listening).filter((spec) => spec?.key !== WAKE_LOCK_KEY);
  return <>{specs.flatMap((spec) => (spec === null ? [] : [<p key={spec.key} className="plate" style={{ padding: "0.75rem 1rem" }}>{t(spec.key, spec.params)}</p>]))}</>;
}
/** "Please keep the screen on": one small line under the action, so it does not push the call content down. */
function KeepAwake({ listening }: Readonly<{ listening: StationViewState }>) {
  const { t } = useI18n();
  if (!noteSpecs(listening).some((spec) => spec?.key === WAKE_LOCK_KEY)) return null;
  return <p className="plate fs-18 text-center" style={{ padding: "0.5rem 1rem" }}>{t(WAKE_LOCK_KEY)}</p>;
}
function Transcript({ lines }: Readonly<{ lines: readonly string[] }>) {
  const { t } = useI18n();
  if (lines.length === 0) return null;
  return (
    <section aria-label={t("station.transcript.title")} className="plate station-transcript flex flex-col gap-1" style={{ padding: "0.75rem 1rem" }}>
      {lines.map((line, index) => (
        <p key={`${index}-${line}`}>{line}</p>
      ))}
    </section>
  );
}
function Panels(props: StationScreenProps): ReactNode {
  const { t } = useI18n();
  const { listening, view } = props;
  const { station } = view;
  const stage = station.displayedStage;
  const quiet = isPressure(stage);
  const live = listening.phase === "listening";
  const hero = !live && stage === 0 && !props.controls;
  const breathing = live && stage === 0;
  const badge = live && (station.degraded || !view.sessionOpen);
  return (
    <>
      {hero ? <StationHero /> : <Meter stage={stage} />}
      {breathing ? <ListeningStatus breathing /> : null}
      <RiteCard stage={stage} />
      {badge ? <DegradedBadge /> : null}
      <FamilyPlates view={view} quiet={quiet} />
      {quiet ? null : <Transcript lines={view.transcript} />}
      <Notes listening={listening} />
      {view.secretUnreadable ? <p className="plate" style={{ padding: "0.75rem 1rem" }}>{t(SECRET_UNREADABLE_KEY)}</p> : null}
      {props.controls ?? (
        <StationControls listening={listening} onStart={props.onStart} onStop={props.onStop} status={breathing || stage >= 3 ? null : <ListeningStatus breathing={false} />} />
      )}
      <KeepAwake listening={listening} />
      {props.extra}
      {quiet || props.controls ? null : <SettingsLink />}
      {quiet || props.controls || live ? null : <ReplayLink />}
    </>
  );
}
/** The station: a meter, one rite line, one button. It gets quieter as the call gets worse. */
export function StationScreen(props: StationScreenProps) {
  const { t } = useI18n();
  const { view } = props;
  const { station } = view;
  const keenOpen = keenCardOpen(station.keen);
  useAnnounceMessages([...stationMessages(props.listening, view, keenOpen), ...(props.announce ?? [])]);
  return (
    <StationFrame footer={!keenOpen} stage={keenOpen || (station.keen.fired && !station.restored) ? 5 : station.displayedStage}>
      {keenOpen ? (
        <StationKeen hasSecret={props.hasSecret} hangupRequested={station.keenHangup} stopped={props.listening.stoppedOpen} voicePlaying={station.speaking?.kind === "keen"} onClose={props.onCloseKeen} />
      ) : (
        <>
          <h1 className="sr-only">
            {t("station.app")}
          </h1>
          <Panels {...props} />
          {station.hangupPrompt ? <HangupPrompt onDismiss={props.onDismissHangup} /> : null}
        </>
      )}
    </StationFrame>
  );
}
