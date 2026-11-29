import { useState } from "react";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { applyForWhom } from "../settings/settings-store.ts";
import { DoneStep } from "./DoneStep.tsx";
import { ForWhomStep } from "./ForWhomStep.tsx";
import { LanguageStep } from "./LanguageStep.tsx";
import { NicknameStep } from "./NicknameStep.tsx";
import { nextStep, type SetupStep } from "./steps.ts";
import { saveStation } from "./stations-client.ts";

export type SetupFlowProps = Readonly<{
  /** Start at a step, which is how Settings reaches each step again. */
  initialStep?: SetupStep;
  fetchFn?: typeof fetch;
  storage?: Storage;
  onFinish?: () => void;
}>;

const browserFetch: typeof fetch = (...args) => fetch(...args);
const goHome = (): void => window.location.assign("/");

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
        <ForWhomStep
          onSkip={advance}
          onChoose={(forParent) => (update(applyForWhom(settings, forParent)), advance())}
        />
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
    case "done":
      return <DoneStep onFinish={onFinish} />;
  }
}
