import { useId, useState } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { MAX_SECRET_CHARS, PrivateStoreError, type OpenedStore, type Secret } from "../private/store.ts";
import { StepFrame } from "./StepFrame.tsx";
import { checkSecretWord } from "./secret-input.ts";

export type SecretWordStepProps = Readonly<{ store: OpenedStore; onNext: () => void; onSkip: () => void }>;

function errorKey(error: unknown): string {
  if (error instanceof PrivateStoreError && error.kind === "quota") return "setup.private.quota";
  return "setup.private.cannot_keep";
}

type Save = Readonly<{ problem: string | null; setProblem: (key: string | null) => void; save: (secret: Secret) => Promise<void> }>;

function useSave(props: SecretWordStepProps): Save {
  const [problem, setProblem] = useState<string | null>(props.store.available ? null : "setup.private.cannot_keep");
  const save = async (secret: Secret): Promise<void> => {
    try {
      await props.store.store.putSecret(secret);
      props.onNext();
    } catch (error) {
      setProblem(errorKey(error));
    }
  };
  return { problem, setProblem, save };
}

function SecretForm({ save, setProblem }: Pick<Save, "save" | "setProblem">) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const id = useId();
  const saveTyped = (): void => {
    const checked = checkSecretWord(value);
    if (!checked.ok) return setProblem(checked.errorKey);
    setProblem(null);
    void save({ has: true, word: checked.word });
  };
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={id}>{t("setup.secret.label")}</label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={MAX_SECRET_CHARS}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(event) => setValue(event.target.value)}
        className="station-input station-secret-input"
      />
      <button type="button" onClick={saveTyped} className="station-button">
        {t("setup.secret.save")}
      </button>
      <button type="button" onClick={() => void save({ has: true, word: null })} className="station-button">
        {t("setup.secret.have")}
      </button>
      <button type="button" onClick={() => void save({ has: false, word: null })} className="station-button">
        {t("setup.secret.none")}
      </button>
    </div>
  );
}

/** Setup step: does the family have a secret word? It is kept on this device and never shown again. */
export function SecretWordStep(props: SecretWordStepProps) {
  const { t } = useI18n();
  const { problem, setProblem, save } = useSave(props);
  return (
    <StepFrame step="secret" titleKey="setup.secret.title" onSkip={props.onSkip}>
      <p>{t("setup.secret.body")}</p>
      {problem ? <p role="alert">{t(problem, { max: MAX_SECRET_CHARS })}</p> : null}
      {props.store.available ? <SecretForm save={save} setProblem={setProblem} /> : null}
    </StepFrame>
  );
}
