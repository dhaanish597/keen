import { useId, useRef, useState, type FormEvent } from "react";
import type { Lang } from "@keen/engine";
import { NICKNAME_MAX } from "@keen/engine/switchboard";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { NameTag } from "../art/station-pictos.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { StepFrame } from "./StepFrame.tsx";
import { checkNickname } from "./nickname-input.ts";
import { createStation, type StoredStation } from "./stations-client.ts";

export type NicknameStepProps = Readonly<{
  lang: Lang;
  fetchFn: typeof fetch;
  onRegistered: (station: StoredStation) => void;
  onSkip: () => void;
}>;
type Phase = "idle" | "working" | "failed";

function FailedPanel(props: Readonly<{ onRetry: () => void; onContinue: () => void }>) {
  const { t } = useI18n();
  return (
    <div role="alert" className="flex flex-col gap-3">
      <p>{t("setup.station.failed")}</p>
      <button type="button" onClick={props.onRetry} className="btn-plate w-full">
        {t("setup.station.retry")}
      </button>
      <button type="button" onClick={props.onContinue} className="plate plate-button">
        {t("setup.station.continue")}
      </button>
    </div>
  );
}

type Register = Readonly<{
  phase: Phase;
  errorKey: string | null;
  submit: (event?: FormEvent) => Promise<void>;
}>;

/** Checks the name, then registers the station once, however many times submit is called. */
function useRegister(value: string, props: NicknameStepProps): Register {
  const { lang, fetchFn, onRegistered } = props;
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const sending = useRef(false);
  const submit = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault();
    const checked = checkNickname(value);
    setErrorKey(checked.ok ? null : checked.errorKey);
    if (!checked.ok || sending.current) return;
    sending.current = true;
    setPhase("working");
    const result = await createStation(fetchFn, { nickname: checked.nickname, lang });
    sending.current = false;
    if (result.ok) onRegistered(result.station);
    else setPhase("failed");
  };
  return { phase, errorKey, submit };
}

export function NicknameStep(props: NicknameStepProps) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const { phase, errorKey, submit } = useRegister(value, props);
  const inputId = useId();
  useAnnounceMessages([phase === "working" ? { id: "nickname:working", say: (tr) => tr("setup.station.working") } : null]);
  return (
    <StepFrame step="nickname" titleKey="setup.nickname.title" onSkip={props.onSkip} icon={<NameTag size={56} />}>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3" noValidate>
        <label htmlFor={inputId} className="text-[22px]">{t("setup.nickname.label", { max: NICKNAME_MAX })}</label>
        <input
          id={inputId}
          type="text"
          value={value}
          maxLength={NICKNAME_MAX}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={errorKey !== null}
          aria-describedby={errorKey ? `${inputId}-error` : undefined}
          autoComplete="off"
          className="field-plate"
        />
        {errorKey ? <p id={`${inputId}-error`} role="alert">{t(errorKey, { max: NICKNAME_MAX })}</p> : null}
        <p>{phase === "working" ? t("setup.station.working") : ""}</p>
        {phase === "failed" ? (
          <FailedPanel onRetry={() => void submit()} onContinue={props.onSkip} />
        ) : (
          <button type="submit" disabled={phase === "working"} className="btn-plate w-full">
            {t("setup.nickname.next")}
          </button>
        )}
      </form>
    </StepFrame>
  );
}
