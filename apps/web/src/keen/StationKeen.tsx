import { Speaker } from "../art/index.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { HelpFooter } from "../station/ui/HelpFooter.tsx";
import { KeenCard } from "./KeenCard.tsx";
export type StationKeenProps = Readonly<{
  /** The family set a secret word at setup. The word itself never reaches this component. */
  hasSecret: boolean;
  /** A guardian pressed Hang up now while the card is open: the headline changes. */
  hangupRequested: boolean;
  /** Listening stopped on an error. The card stays, and one short note says so (bugfix-keen-card-self-close). */
  stopped?: boolean;
  /** Keen is speaking its lines right now (the station's speech job is the keen). */
  voicePlaying?: boolean;
  onClose: () => void;
}>;
function SpeakingPlate() {
  const { t } = useI18n();
  return (
    <p data-testid="keen-speaking" className="plate flex items-center gap-3 text-[22px] font-bold" style={{ padding: "0.5rem 1rem" }}>
      <Speaker size={32} />
      {t("keen.station.speaking")}
    </p>
  );
}
/** The station's stage-5 card: three lines, one action, and the help footer. Nothing else shows. */
export function StationKeen({ hasSecret, hangupRequested, stopped = false, voicePlaying = false, onClose }: StationKeenProps) {
  const { t } = useI18n();
  return (
    <KeenCard
      headlineKey={hangupRequested ? "hangup.prompt.title" : "keen.card.headline"}
      lineKeys={[hasSecret ? "keen.card.rite.secret" : "keen.card.rite.callback", "keen.card.ward"]}
      action={{ labelKey: "keen.station.action", kind: "hold_close", onActivate: onClose }}
      onClose={onClose}
      footer={
        <div className="station-text flex flex-col gap-3">
          {voicePlaying ? <SpeakingPlate /> : null}
          {stopped ? <p data-testid="keen-stopped-note">{t("station.listening.stopped")}</p> : null}
          <HelpFooter />
        </div>
      }
    />
  );
}
