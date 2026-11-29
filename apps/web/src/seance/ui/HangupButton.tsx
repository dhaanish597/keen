import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { HangupAvailability, HangupStatus } from "../core/hangup-gate.ts";
export type HangupButtonProps = Readonly<{
  nickname: string;
  status: HangupStatus;
  availability: HangupAvailability;
  onPress: () => void;
  /** False while the keen card is open: its own second line announces the same status. */
  announce?: boolean;
}>;
const STATUS_KEY: Readonly<Record<Exclude<HangupStatus, "idle">, string>> = {
  sent: "seance.hangup.sent", seen: "seance.hangup.seen", unconfirmed: "seance.hangup.unconfirmed",
};
function noteKey(status: HangupStatus, availability: HangupAvailability): string | null {
  if (status !== "idle") return STATUS_KEY[status];
  if (availability === "offline") return "seance.hangup.offline";
  return availability === "wait" ? "seance.hangup.wait" : null;
}
/** The one main action: asks the station to ask the user to hang up. It never ends or dials a call. */
export function HangupButton(props: HangupButtonProps) {
  const { t } = useI18n();
  const blocked = props.availability !== "ready";
  const key = noteKey(props.status, props.availability);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button" className="station-button aria-disabled:opacity-60" style={{ minHeight: 56 }}
        aria-disabled={blocked || undefined} onClick={blocked ? undefined : props.onPress}
      >
        {t("seance.hangup.action")}
      </button>
      <p {...(props.announce === false ? {} : { role: "status", "aria-live": "polite" as const })} className="min-h-6 text-lg">{key === null ? "" : t(key, { nickname: props.nickname })}</p>
    </div>
  );
}
