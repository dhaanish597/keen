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
  onClose: () => void;
}>;
/** The station's stage-5 card: three lines, one action, and the help footer. Nothing else shows. */
export function StationKeen({ hasSecret, hangupRequested, stopped = false, onClose }: StationKeenProps) {
  const { t } = useI18n();
  return (
    <KeenCard
      headlineKey={hangupRequested ? "hangup.prompt.title" : "keen.card.headline"}
      lineKeys={[hasSecret ? "keen.card.rite.secret" : "keen.card.rite.callback", "keen.card.ward"]}
      action={{ labelKey: "keen.station.action", kind: "hold_close", onActivate: onClose }}
      onClose={onClose}
      footer={
        <div className="station-text flex flex-col gap-3">
          {stopped ? <p data-testid="keen-stopped-note">{t("station.listening.stopped")}</p> : null}
          <HelpFooter />
        </div>
      }
    />
  );
}
