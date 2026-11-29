// The guardian's stage-5 card (the-keen R7): KeenCard with Hang up now as its one action, a separate
// hold area to close a false alarm (D52), and the nickname in the headline. The hang-up goes through
// the séance's one gate, so this card and the main button can never send two requests in 10 s.
import { KeenCard } from "../keen/KeenCard.tsx";
import type { HangupAvailability, HangupStatus } from "./core/hangup-gate.ts";
export type SeanceKeenProps = Readonly<{
  nickname: string;
  hangupStatus: HangupStatus;
  availability: HangupAvailability;
  soundLocked: boolean;
  onHangup: () => void;
  onClose: () => void;
}>;
function statusLine(status: HangupStatus, availability: HangupAvailability): string {
  if (status === "sent") return "seance.hangup.sent";
  if (status === "seen") return "seance.hangup.seen";
  if (status === "unconfirmed") return "seance.hangup.unconfirmed";
  if (availability === "offline") return "seance.hangup.offline";
  return availability === "wait" ? "seance.hangup.wait" : "seance.keen.line";
}
export function SeanceKeen(props: SeanceKeenProps) {
  return (
    <KeenCard
      headlineKey="keen.guardian.headline"
      lineKeys={["stage.5.plain", statusLine(props.hangupStatus, props.availability)]}
      params={{ nickname: props.nickname }}
      secondaryLabelKey={props.soundLocked ? "seance.sound.locked" : "keen.guardian.folklore"}
      action={{ labelKey: "seance.hangup.action", kind: "press", onActivate: props.onHangup, disabled: props.availability === "offline" }}
      closeLabelKey="seance.keen.close"
      onClose={props.onClose}
    />
  );
}
