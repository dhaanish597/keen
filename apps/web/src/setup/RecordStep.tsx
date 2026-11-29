import type { ReactNode } from "react";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { Microphone, Speaker } from "../art/index.ts";
import { Reel } from "../art/station-pictos.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import type { BrowserRecorderDeps } from "../private/browser.ts";
import type { OpenedStore } from "../private/store.ts";
import { MoreDetails } from "./MoreDetails.tsx";
import { StepFrame } from "./StepFrame.tsx";
import { useRecordFlow, type RecordFlow } from "./useRecordFlow.ts";

export type RecordStepProps = Readonly<{
  store: OpenedStore;
  recorderDeps: BrowserRecorderDeps | null;
  play: (clip: Blob) => Promise<void>;
  persist: () => Promise<boolean>;
  onNext: () => void;
  onSkip: () => void;
}>;

function Controls({ flow, onNext }: Readonly<{ flow: RecordFlow; onNext: () => void }>) {
  const { t } = useI18n();
  const button = (labelKey: string, onClick: () => void, primary = false, icon?: ReactNode) => (
    <button type="button" onClick={onClick} className={primary ? "btn-plate w-full" : "plate plate-button"}>
      {icon}
      {t(labelKey)}
    </button>
  );
  if (flow.phase === "recording") {
    return (
      <>
        <p>{t("setup.record.recording")}</p>
        {button("setup.record.stop", () => void flow.stop(), true)}
      </>
    );
  }
  if (!flow.hasClip) return button("setup.record.start", () => void flow.start(), true, <Microphone size={36} />);
  return (
    <>
      {button("setup.record.play", () => void flow.play(), false, <Speaker size={36} />)}
      {button("setup.record.again", () => void flow.start())}
      {button("setup.record.delete", () => void flow.remove())}
      {button("setup.record.next", onNext, true)}
    </>
  );
}

/** Setup step: record the family voice line (at most 15 s). It never leaves this device. */
export function RecordStep(props: RecordStepProps) {
  const { t } = useI18n();
  const flow = useRecordFlow(props);
  const message = flow.blockedKey ? { key: flow.blockedKey, kind: "alert" as const } : flow.note;
  const status = message?.kind === "status" ? message.key : null;
  useAnnounceMessages([
    flow.phase === "recording" ? { id: "record:recording", say: (tr) => tr("setup.record.recording") } : null,
    status === null ? null : { id: `record:${status}`, say: (tr) => tr(status) },
  ]);
  return (
    <StepFrame step="record" titleKey="setup.record.title" onSkip={props.onSkip} icon={<Reel size={56} />}>
      <div className="plate flex flex-col gap-1">
        <p className="text-[20px] font-bold">{t("setup.record.script_label")}</p>
        <p className="text-[26px] font-bold leading-snug">{t("setup.record.script")}</p>
      </div>
      <MoreDetails>{t("setup.record.why")}</MoreDetails>
      {message ? <p {...(message.kind === "alert" ? { role: "alert" } : {})}>{t(message.key)}</p> : null}
      {flow.blockedKey ? null : <Controls flow={flow} onNext={props.onNext} />}
    </StepFrame>
  );
}
