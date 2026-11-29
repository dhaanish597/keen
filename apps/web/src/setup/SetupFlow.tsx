import { useState } from "react";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { applyForWhom } from "../settings/settings-store.ts";
import { browserRecorderDeps, persistStorage, playBlob, type BrowserRecorderDeps } from "../private/browser.ts";
import type { OpenedStore } from "../private/store.ts";
import { usePrivateStore } from "../private/usePrivateStore.ts";
import { DoneStep } from "./DoneStep.tsx";
import { ForWhomStep } from "./ForWhomStep.tsx";
import { LanguageStep } from "./LanguageStep.tsx";
import { PairStep } from "./PairStep.tsx";
import { NicknameStep } from "./NicknameStep.tsx";
import { RecordStep } from "./RecordStep.tsx";
import { SecretWordStep } from "./SecretWordStep.tsx";
import { nextStep, type SetupStep } from "./steps.ts";
import { saveStation } from "./stations-client.ts";

export type SetupFlowProps = Readonly<{
  /** Start at a step, which is how Settings reaches each step again. */
  initialStep?: SetupStep;
  fetchFn?: typeof fetch;
  storage?: Storage;
  onFinish?: () => void;
  /** Test seams: the private store and the recorder environment. */
  privateStore?: OpenedStore;
  recorderDeps?: BrowserRecorderDeps | null;
}>;

const browserFetch: typeof fetch = (...args) => fetch(...args);
const goHome = (): void => window.location.assign("/");

/** The steps that keep something private on this device (the family voice line, the secret word). */
function PrivateStep(props: Readonly<{ step: "record" | "secret"; flow: SetupFlowProps; advance: () => void }>) {
  const { step, flow, advance } = props;
  const store = usePrivateStore(flow.privateStore);
  const recorderDeps = flow.recorderDeps === undefined ? browserRecorderDeps() : flow.recorderDeps;
  if (store === null) return null;
  if (step === "secret") return <SecretWordStep store={store} onNext={advance} onSkip={advance} />;
  return (
    <RecordStep
      store={store}
      recorderDeps={recorderDeps}
      play={playBlob}
      persist={persistStorage}
      onNext={advance}
      onSkip={advance}
    />
  );
}

/** Setup, one step per screen. Every step can be skipped. */
export function SetupFlow(props: SetupFlowProps) {
  const { initialStep = "language", fetchFn = browserFetch, onFinish = goHome } = props;
  const storage = props.storage ?? window.localStorage;
  const { settings, update } = useSettings();
  const [step, setStep] = useState<SetupStep>(initialStep);
  const advance = (): void => setStep((current) => nextStep(current));
  switch (step) {
    case "language":
      return <LanguageStep onSkip={advance} onChoose={(lang) => (update({ lang }), advance())} />;
    case "for_whom":
      return (
        <ForWhomStep onSkip={advance} onChoose={(forParent) => (update(applyForWhom(settings, forParent)), advance())} />
      );
    case "nickname":
      return (
        <NicknameStep
          lang={settings.lang}
          fetchFn={fetchFn}
          onSkip={advance}
          onRegistered={(station) => (saveStation(storage, station), advance())}
        />
      );
    case "pair":
      return <PairStep fetchFn={fetchFn} storage={storage} onNext={advance} onSkip={advance} />;
    case "record":
    case "secret":
      return <PrivateStep step={step} flow={props} advance={advance} />;
    case "done":
      return <DoneStep onFinish={onFinish} />;
  }
}
