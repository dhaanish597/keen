import { useId, useState } from "react";
import { Padlock } from "../art/station-pictos.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { MAX_SECRET_CHARS, PrivateStoreError, type OpenedStore, type Secret } from "../private/store.ts";
import { MoreDetails } from "./MoreDetails.tsx";
import { StepFrame } from "./StepFrame.tsx";
import { checkSpellings } from "./secret-input.ts";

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

type FieldProps = Readonly<{ labelKey: string; value: string; onChange: (value: string) => void }>;
function SpellingField({ labelKey, value, onChange }: FieldProps) {
  const { t } = useI18n();
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="text-[22px]">{t(labelKey)}</label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={MAX_SECRET_CHARS}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        className="field-plate station-secret-input"
      />
    </>
  );
}
function SecretForm({ save, setProblem }: Pick<Save, "save" | "setProblem">) {
  const { t } = useI18n();
  const [typed, setTyped] = useState({ word: "", hindi: "", tamil: "" });
  const saveTyped = (): void => {
    const checked = checkSpellings(typed);
    if (!checked.ok) return setProblem(checked.errorKey);
    setProblem(null);
    void save(checked.secret);
  };
  return (
    <div className="flex flex-col gap-3">
      <SpellingField labelKey="setup.secret.label" value={typed.word} onChange={(word) => setTyped({ ...typed, word })} />
      <SpellingField labelKey="setup.secret.hindi.label" value={typed.hindi} onChange={(hindi) => setTyped({ ...typed, hindi })} />
      <SpellingField labelKey="setup.secret.tamil.label" value={typed.tamil} onChange={(tamil) => setTyped({ ...typed, tamil })} />
      <button type="button" onClick={saveTyped} className="btn-plate w-full">
        {t("setup.secret.save")}
      </button>
      <button type="button" onClick={() => void save({ has: true, word: null })} className="plate plate-button">
        {t("setup.secret.have")}
      </button>
      <button type="button" onClick={() => void save({ has: false, word: null })} className="plate plate-button">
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
    <StepFrame step="secret" titleKey="setup.secret.title" onSkip={props.onSkip} icon={<Padlock size={56} />}>
      <MoreDetails>{t("setup.secret.body")}</MoreDetails>
      {problem ? <p role="alert">{t(problem, { max: MAX_SECRET_CHARS })}</p> : null}
      {props.store.available ? <SecretForm save={save} setProblem={setProblem} /> : null}
    </StepFrame>
  );
}
