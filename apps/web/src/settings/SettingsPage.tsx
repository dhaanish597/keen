// `/settings` on the station: sound, language and calm mode, the paired family, the secret word, the
// family's recording, and "Remove this station". Calm and plain: no countdowns, one action per
// section. Nothing here listens, so it sits outside the consent screen.
import { useEffect, useRef } from "react";
import { CalmSwitch } from "../a11y/CalmSwitch.tsx";
import { Gear } from "../art/index.ts";
import { KeyPicto, SettingsHero } from "../art/yard-settings.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import type { OpenedStore } from "../private/store.ts";
import { usePrivateStore } from "../private/usePrivateStore.ts";
import { SecretWordSettings } from "../setup/SecretWordSettings.tsx";
import { loadStation } from "../setup/stations-client.ts";
import { StationFrame } from "../station/ui/StationFrame.tsx";
import { FamilySection } from "./FamilySection.tsx";
import { LanguageSetting } from "./LanguageSetting.tsx";
import { RecordingSection } from "./RecordingSection.tsx";
import { RemoveStation } from "./RemoveStation.tsx";
import { SettingSection } from "./SettingSection.tsx";
import { SoundSetting } from "./SoundSetting.tsx";
export type SettingsPageProps = Readonly<{
  fetchFn?: typeof fetch;
  /** Test seams: the two storages, IndexedDB and the opened private store. */
  storage?: Storage;
  sessionStorage?: Storage;
  idb?: IDBFactory | undefined;
  privateStore?: OpenedStore;
}>;
const LINK = "btn-plate bg-plate text-ink";
const liveFetch: typeof fetch = (...args) => fetch(...args);
function SecretSection({ opened }: Readonly<{ opened: OpenedStore }>) {
  const { t } = useI18n();
  return (
    <SettingSection id="settings-secret" title={t("settings.secret.title")} picto={<KeyPicto size={44} />}>
      <SecretWordSettings store={opened.store} />
    </SettingSection>
  );
}

function DisplaySection() {
  const { t } = useI18n();
  return (
    <SettingSection id="settings-display" title={t("settings.display.title")} picto={<Gear size={44} />}>
      <CalmSwitch />
    </SettingSection>
  );
}

export default function SettingsPage(props: SettingsPageProps) {
  const { t } = useI18n();
  const local = props.storage ?? window.localStorage;
  const opened = usePrivateStore(props.privateStore);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const station = loadStation(local);
  const fetchFn = props.fetchFn ?? liveFetch;
  return (
    <StationFrame>
      <header className="flex items-center justify-between gap-4">
        <h1 ref={heading} tabIndex={-1} className="font-heading" style={{ outline: "none", boxShadow: "none" }}>{t("settings.page.title")}</h1>
        <SettingsHero size={150} className="h-auto w-28 shrink-0 sm:w-40" />
      </header>
      <a href="/" className={LINK}>{t("settings.page.back")}</a>
      <SoundSetting />
      <LanguageSetting />
      <DisplaySection />
      <FamilySection fetchFn={fetchFn} station={station} />
      {opened === null ? null : <SecretSection opened={opened} />}
      {opened === null ? null : <RecordingSection opened={opened} />}
      <a href="/setup" className={LINK}>{t("settings.page.setup_again")}</a>
      {opened === null ? null : (
        <RemoveStation
          fetchFn={fetchFn} station={station} opened={opened} local={local}
          session={props.sessionStorage ?? window.sessionStorage} idb={"idb" in props ? props.idb : window.indexedDB}
        />
      )}
    </StationFrame>
  );
}
