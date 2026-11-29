import { useState } from "react";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import type { OpenedStore } from "../private/store.ts";
import type { StoredStation } from "../setup/stations-client.ts";
import { Trash } from "../art/yard-settings.tsx";
import { HoldButton } from "./HoldButton.tsx";
import { SettingSection } from "./SettingSection.tsx";
import { removeStationOnServer } from "./station-api.ts";
import { eraseStationData } from "./station-data.ts";
type Phase = "idle" | "working" | "failed" | "done" | "partial";
export type RemoveStationProps = Readonly<{
  fetchFn: typeof fetch;
  station: StoredStation | null;
  opened: OpenedStore;
  local: Storage;
  session: Storage;
  idb: IDBFactory | undefined;
}>;
const MESSAGE: Readonly<Record<Exclude<Phase, "idle">, string>> = {
  working: "settings.remove.working", failed: "settings.remove.failed", done: "settings.remove.done", partial: "settings.remove.partial",
};
/**
 * "Remove this station": the service first, so a failure leaves everything in place and the owner can
 * try again; then this device. Held for 2 seconds, so a tap cannot do it.
 */
export function RemoveStation(props: RemoveStationProps) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("idle");
  useAnnounceMessages([phase === "idle" ? null : { id: `settings:remove:${phase}`, say: (tr) => tr(MESSAGE[phase]) }]);
  const run = async (): Promise<void> => {
    setPhase("working");
    if (props.station !== null && (await removeStationOnServer(props.fetchFn, props.station.credential)) === "failed") return setPhase("failed");
    const store = props.opened.available ? props.opened.store : null;
    const result = await eraseStationData({ local: props.local, session: props.session, idb: props.idb, store });
    setPhase(result.ok ? "done" : "partial");
  };
  const finished = phase === "done" || phase === "partial";
  return (
    <SettingSection id="settings-remove" title={t("settings.remove.title")} picto={<Trash size={44} />}>
      <p>{t("settings.remove.short")}</p>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-bold [&::-webkit-details-marker]:hidden" style={{ minHeight: 56 }}>
          {t("settings.more")}
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="transition-transform duration-200 group-open:rotate-180">
            <path d="M5 9 L12 16 L19 9" />
          </svg>
        </summary>
        <p>{t("settings.remove.body")}</p>
      </details>
      {props.station === null ? <p className="font-bold">{t("settings.remove.no_station")}</p> : null}
      {phase !== "idle" ? <p className="font-bold">{t(MESSAGE[phase])}</p> : null}
      {finished ? (
        <a href="/" className="btn-plate">{t("settings.remove.again")}</a>
      ) : (
        <HoldButton labelKey="settings.remove.hold" hintKey="settings.remove.hint" onComplete={() => void run()} disabled={phase === "working"} />
      )}
    </SettingSection>
  );
}
