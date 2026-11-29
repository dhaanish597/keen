import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { GuardianRow } from "../setup/GuardianRow.tsx";
import type { StoredStation } from "../setup/stations-client.ts";
import { useGuardianList } from "./useGuardianList.ts";
/** The paired family, each with Unpair. Unpairing removes the guardian row, including a Telegram chat ID. */
export function FamilySection({ fetchFn, station }: Readonly<{ fetchFn: typeof fetch; station: StoredStation | null }>) {
  const { t } = useI18n();
  const list = useGuardianList(fetchFn, station?.credential ?? null);
  useAnnounceMessages([list.status === "failed" ? { id: "settings:family:failed", say: (tr) => tr("settings.family.failed") } : null]);
  return (
    <section aria-labelledby="settings-family" className="flex flex-col gap-3">
      <h2 id="settings-family" className="font-heading text-2xl font-semibold">{t("settings.family.title")}</h2>
      <p>{t("settings.family.intro")}</p>
      {station === null ? <p>{t("setup.pair.needs_station")}</p> : null}
      {list.status === "failed" ? (
        <>
          <p>{t("settings.family.failed")}</p>
          <button type="button" onClick={list.reload} className="station-secondary self-start">{t("settings.family.retry")}</button>
        </>
      ) : null}
      {station !== null && list.status === "ready" && list.guardians.length === 0 ? <p>{t("setup.pair.none")}</p> : null}
      {list.guardians.length > 0 ? (
        <ul aria-label={t("setup.pair.guardians")} className="flex flex-col gap-4">
          {list.guardians.map((g) => <GuardianRow key={g.gid} guardian={g} onUnpair={list.unpair} />)}
        </ul>
      ) : null}
    </section>
  );
}
