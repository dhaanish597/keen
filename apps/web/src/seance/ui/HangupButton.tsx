import { PhoneHandset } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { HangupAvailability, HangupStatus } from "../core/hangup-gate.ts";
import { hangupNoteKey } from "./seance-announce.ts";
export type HangupButtonProps = Readonly<{
  nickname: string;
  status: HangupStatus;
  availability: HangupAvailability;
  onPress: () => void;
}>;
/** The one main action: asks the station to ask the user to hang up. It never ends or dials a call. The note under it is plain text; the page's Announcer speaks changes. */
export function HangupButton(props: HangupButtonProps) {
  const { t } = useI18n();
  const blocked = props.availability !== "ready";
  const key = hangupNoteKey(props.status, props.availability);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button" className="btn-plate plate-danger w-full" style={{ minHeight: 64 }}
        aria-disabled={blocked || undefined} onClick={blocked ? undefined : props.onPress}
      >
        <PhoneHandset size={36} className="shrink-0" />
        {t("seance.hangup.action")}
      </button>
      <p className="min-h-6">{key === null ? "" : t(key, { nickname: props.nickname })}</p>
    </div>
  );
}
