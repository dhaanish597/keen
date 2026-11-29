import { useEffect, useState } from "react";
import { Microphone, NoRecording } from "../art/index.ts";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import type { OpenedStore } from "../private/store.ts";
import { SettingSection } from "./SettingSection.tsx";

type Phase = "idle" | "asking" | "deleted" | "failed";
const SECONDARY = "btn-plate bg-plate text-ink";

function Notes({ phase, hasClip, available }: Readonly<{ phase: Phase; hasClip: boolean | null; available: boolean }>) {
  const { t } = useI18n();
  return (
    <>
      {!available ? <p className="font-bold">{t("settings.recording.unavailable")}</p> : null}
      {available && hasClip === true ? <p className="font-bold">{t("settings.recording.have")}</p> : null}
      {available && hasClip === false && phase !== "deleted" ? <p className="font-bold">{t("settings.recording.none")}</p> : null}
      {phase === "deleted" ? <p className="font-bold">{t("settings.recording.deleted")}</p> : null}
      {phase === "failed" ? <p className="font-bold">{t("settings.recording.failed")}</p> : null}
    </>
  );
}

/** The family's recorded voice line: whether one is saved on this device, and a Delete that asks once. */
export function RecordingSection({ opened }: Readonly<{ opened: OpenedStore }>) {
  const { t } = useI18n();
  const [hasClip, setHasClip] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  useEffect(() => {
    // A failed read only means there is nothing to show yet.
    void opened.store.getVoice("family.keen").then((clip) => setHasClip(clip !== null), () => setHasClip(false));
  }, [opened]);
  useAnnounceMessages([
    phase === "deleted" ? { id: "settings:recording:deleted", say: (tr) => tr("settings.recording.deleted") } : null,
    phase === "failed" ? { id: "settings:recording:failed", say: (tr) => tr("settings.recording.failed") } : null,
  ]);
  const remove = async (): Promise<void> => {
    try {
      await opened.store.deleteVoice("family.keen");
      setHasClip(false);
      setPhase("deleted");
    } catch {
      setPhase("failed");
    }
  };
  const Picto = hasClip === true ? Microphone : NoRecording;
  return (
    <SettingSection id="settings-recording" title={t("settings.recording.title")} picto={<Picto size={44} />}>
      <Notes phase={phase} hasClip={hasClip} available={opened.available} />
      {hasClip === true && phase !== "asking" ? (
        <button type="button" onClick={() => setPhase("asking")} className={SECONDARY}>{t("settings.recording.delete")}</button>
      ) : null}
      {phase === "asking" ? (
        <div className="flex flex-col gap-3">
          <p>{t("settings.recording.confirm")}</p>
          <button type="button" onClick={() => void remove()} className="btn-plate plate-danger">{t("settings.recording.yes")}</button>
          <button type="button" onClick={() => setPhase("idle")} className={SECONDARY}>{t("settings.recording.no")}</button>
        </div>
      ) : null}
    </SettingSection>
  );
}
