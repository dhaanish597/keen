import type { ReactNode } from "react";
import { useAnnounceMessages, type Message } from "../../a11y/Announcer.tsx";
import { keenCardOpen } from "../../keen/keen-flags.ts";
import { StationKeen } from "../../keen/StationKeen.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { StationViewState } from "../station-controller.ts";
import type { StationView } from "../runtime.ts";
import { HangupPrompt } from "./HangupPrompt.tsx";
import { DegradedBadge } from "./DegradedBadge.tsx";
import { Meter } from "./Meter.tsx";
import { RiteCard } from "./RiteCard.tsx";
import { isPressure } from "./escalation.ts";
import { StationFrame } from "./StationFrame.tsx";
import { SECRET_UNREADABLE_KEY, noteSpecs, stationMessages } from "./station-announce.ts";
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
/** Plain text: the screen's Announcer says each note once when it appears. */
function Notes({ listening }: Readonly<{ listening: StationViewState }>) {
  const { t } = useI18n();
  return <>{noteSpecs(listening).flatMap((spec) => (spec === null ? [] : [<p key={spec.key}>{t(spec.key, spec.params)}</p>]))}</>;
}
function FamilyNotes({ view }: Readonly<{ view: StationView }>) {
  const { t } = useI18n();
  const { station } = view;
  const alerted = station.notified && (station.cutIn.status === "shown" || station.cutIn.line === "cutin.alerted");
  const lines = [station.cutIn.line ? t(station.cutIn.line) : null, alerted ? t("station.family.alerted") : null, station.joined ? t("station.family.joined") : null];
  const shown = lines.flatMap((line) => (line === null ? [] : [line]));
  if (shown.length === 0) return null;
  return (
    <section data-testid="family-note" className="flex flex-col gap-1">
      {shown.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </section>
  );
}
function Transcript({ lines }: Readonly<{ lines: readonly string[] }>) {
  const { t } = useI18n();
  if (lines.length === 0) return null;
  return (
    <section aria-label={t("station.transcript.title")} className="station-transcript flex flex-col gap-1">
      {lines.map((line, index) => (
        <p key={`${index}-${line}`}>{line}</p>
      ))}
    </section>
  );
}
function Controls(props: Readonly<Pick<StationScreenProps, "listening" | "onStart" | "onStop">>) {
  const { t } = useI18n();
  const live = props.listening.phase === "listening";
  return (
    <section className="flex flex-col gap-3">
      <p>{live ? t("station.listening") : t("station.idle")}</p>
      <button type="button" onClick={live ? props.onStop : props.onStart} className="station-button">
        {live ? t("station.stop") : t("station.start")}
      </button>
    </section>
  );
}
function SettingsLink() {
  const { t } = useI18n();
  return (
    <a href="/settings" className="station-secondary inline-flex items-center self-start">
      {t("station.settings.link")}
    </a>
  );
}
function ReplayLink() {
  const { t } = useI18n();
  return (
    <a href="/replay" className="station-secondary inline-flex items-center self-start">
      {t("replay.link")}
    </a>
  );
}
function Panels(props: StationScreenProps): ReactNode {
  const { t } = useI18n();
  const { listening, view } = props;
  const { station } = view;
  const quiet = isPressure(station.displayedStage);
  const badge = listening.phase === "listening" && (station.degraded || !view.sessionOpen);
  return (
    <>
      <Meter stage={station.displayedStage} />
      {badge ? <DegradedBadge /> : null}
      <RiteCard stage={station.displayedStage} />
      <FamilyNotes view={view} />
      {quiet ? null : <Transcript lines={view.transcript} />}
      <Notes listening={listening} />
      {view.secretUnreadable ? <p>{t(SECRET_UNREADABLE_KEY)}</p> : null}
      {props.controls ?? <Controls listening={listening} onStart={props.onStart} onStop={props.onStop} />}
      {props.extra}
      {quiet || props.controls ? null : <SettingsLink />}
      {quiet || props.controls || listening.phase === "listening" ? null : <ReplayLink />}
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
        <StationKeen hasSecret={props.hasSecret} hangupRequested={station.keenHangup} stopped={props.listening.stoppedOpen} onClose={props.onCloseKeen} />
      ) : (
        <>
          <h1 className={isPressure(station.displayedStage) ? "sr-only" : "font-wordmark text-[32px] font-semibold"}>
            {t("station.app")}
          </h1>
          <Panels {...props} />
          {station.hangupPrompt ? <HangupPrompt onDismiss={props.onDismissHangup} /> : null}
        </>
      )}
    </StationFrame>
  );
}
