import { HelpFooter } from "../station/ui/HelpFooter.tsx";
import { KeenCard } from "./KeenCard.tsx";
export type StationKeenProps = Readonly<{
  /** The family set a secret word at setup. The word itself never reaches this component. */
  hasSecret: boolean;
  /** A guardian pressed Hang up now while the card is open: the headline changes. */
  hangupRequested: boolean;
  onClose: () => void;
}>;
/** The station's stage-5 card: three lines, one action, and the help footer. Nothing else shows. */
export function StationKeen({ hasSecret, hangupRequested, onClose }: StationKeenProps) {
  return (
    <KeenCard
      headlineKey={hangupRequested ? "hangup.prompt.title" : "keen.card.headline"}
      lineKeys={[hasSecret ? "keen.card.rite.secret" : "keen.card.rite.callback", "keen.card.ward"]}
      action={{ labelKey: "keen.station.action", kind: "hold_close", onActivate: onClose }}
      onClose={onClose}
      footer={
        <div className="station-text">
          <HelpFooter />
        </div>
      }
    />
  );
}
