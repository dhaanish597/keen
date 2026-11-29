// `/settings` on the station: sound, language and calm mode, the paired family, the secret word, the
// family's recording, and "Remove this station". Calm and plain: no countdowns, one action per
// section. Nothing here listens, so it sits outside the consent screen.
import { useEffect, useRef } from "react";
import { CalmSwitch } from "../a11y/CalmSwitch.tsx";
import { LanguageSwitch } from "../i18n/LanguageSwitch.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import type { OpenedStore } from "../private/store.ts";
import { usePrivateStore } from "../private/usePrivateStore.ts";
import { SecretWordSettings } from "../setup/SecretWordSettings.tsx";
import { loadStation } from "../setup/stations-client.ts";
import { StationFrame } from "../station/ui/StationFrame.tsx";
import { FamilySection } from "./FamilySection.tsx";
import { RecordingSection } from "./RecordingSection.tsx";
import { RemoveStation } from "./RemoveStation.tsx";
import { SoundSetting } from "./SoundSetting.tsx";
export type SettingsPageProps = Readonly<{
  fetchFn?: typeof fetch;
  /** Test seams: the two storages, IndexedDB and the opened private store. */
  storage?: Storage;
  sessionStorage?: Storage;
  idb?: IDBFactory | undefined;
  privateStore?: OpenedStore;
}>;
const liveFetch: typeof fetch = (...args) => fetch(...args);
function Preferences() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="settings-display" className="flex flex-col gap-4">
      <h2 id="settings-display" className="font-heading text-2xl font-semibold">{t("settings.tools.open")}</h2>
      <SoundSetting />
      <LanguageSwitch />
      <CalmSwitch />
    </section>
  );
}
function SecretSection({ opened }: Readonly<{ opened: OpenedStore }>) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="settings-secret" className="flex flex-col gap-3">
      <h2 id="settings-secret" className="font-heading text-2xl font-semibold">{t("settings.secret.title")}</h2>
      <SecretWordSettings store={opened.store} />
    </section>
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
      <h1 ref={heading} tabIndex={-1} className="font-heading text-[32px] font-semibold outline-none">{t("settings.page.title")}</h1>
      <a href="/" className="station-secondary inline-flex items-center self-start">{t("settings.page.back")}</a>
      <Preferences />
      <FamilySection fetchFn={fetchFn} station={station} />
      {opened === null ? null : <SecretSection opened={opened} />}
      {opened === null ? null : <RecordingSection opened={opened} />}
      <a href="/setup" className="station-secondary inline-flex items-center self-start">{t("settings.page.setup_again")}</a>
      {opened === null ? null : (
        <RemoveStation
          fetchFn={fetchFn} station={station} opened={opened} local={local}
          session={props.sessionStorage ?? window.sessionStorage} idb={"idb" in props ? props.idb : window.indexedDB}
        />
      )}
    </StationFrame>
  );
}
