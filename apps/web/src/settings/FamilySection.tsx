import { Family } from "../art/index.ts";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import type { StoredStation } from "../setup/stations-client.ts";
import { FamilyMember } from "./FamilyMember.tsx";
import { SettingSection } from "./SettingSection.tsx";
import { useGuardianList } from "./useGuardianList.ts";

/** The paired family, each with Unpair. Unpairing removes the guardian row, including a Telegram chat ID. */
export function FamilySection({ fetchFn, station }: Readonly<{ fetchFn: typeof fetch; station: StoredStation | null }>) {
  const { t } = useI18n();
  const list = useGuardianList(fetchFn, station?.credential ?? null);
  useAnnounceMessages([list.status === "failed" ? { id: "settings:family:failed", say: (tr) => tr("settings.family.failed") } : null]);
  return (
    <SettingSection id="settings-family" title={t("settings.family.title")} picto={<Family size={44} />}>
      <p>{t("settings.family.intro")}</p>
      {station === null ? <p className="font-bold">{t("setup.pair.needs_station")}</p> : null}
      {list.status === "failed" ? (
        <>
          <p className="font-bold">{t("settings.family.failed")}</p>
          <button type="button" onClick={list.reload} className="btn-plate self-start">{t("settings.family.retry")}</button>
        </>
      ) : null}
      {station !== null && list.status === "ready" && list.guardians.length === 0 ? <p className="font-bold">{t("setup.pair.none")}</p> : null}
      {list.guardians.length > 0 ? (
        <ul aria-label={t("setup.pair.guardians")} className="flex flex-col gap-3">
          {list.guardians.map((g) => <FamilyMember key={g.gid} guardian={g} onUnpair={list.unpair} />)}
        </ul>
      ) : null}
    </SettingSection>
  );
}
