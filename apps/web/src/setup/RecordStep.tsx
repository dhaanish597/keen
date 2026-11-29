import { useI18n } from "../i18n/I18nProvider.tsx";
import type { BrowserRecorderDeps } from "../private/browser.ts";
import type { OpenedStore } from "../private/store.ts";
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
  const button = (labelKey: string, onClick: () => void, extra = "") => (
    <button type="button" onClick={onClick} className={`station-button ${extra}`}>
      {t(labelKey)}
    </button>
  );
  if (flow.phase === "recording") {
    return (
      <>
        <p role="status">{t("setup.record.recording")}</p>
        {button("setup.record.stop", () => void flow.stop())}
      </>
    );
  }
  if (!flow.hasClip) return button("setup.record.start", () => void flow.start());
  return (
    <>
      {button("setup.record.play", () => void flow.play())}
      {button("setup.record.again", () => void flow.start())}
      {button("setup.record.delete", () => void flow.remove())}
      {button("setup.record.next", onNext)}
    </>
  );
}

/** Setup step: record the family voice line (at most 15 s). It never leaves this device. */
export function RecordStep(props: RecordStepProps) {
  const { t } = useI18n();
  const flow = useRecordFlow(props);
  const message = flow.blockedKey ? { key: flow.blockedKey, kind: "alert" as const } : flow.note;
  return (
    <StepFrame step="record" titleKey="setup.record.title" onSkip={props.onSkip}>
      <p>{t("setup.record.why")}</p>
      <p className="opacity-80">{t("setup.record.script_label")}</p>
      <p className="font-semibold">{t("setup.record.script")}</p>
      {message ? <p role={message.kind === "alert" ? "alert" : "status"}>{t(message.key)}</p> : null}
      {flow.blockedKey ? null : <Controls flow={flow} onNext={props.onNext} />}
    </StepFrame>
  );
}
