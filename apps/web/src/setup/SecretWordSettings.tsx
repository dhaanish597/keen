import { useEffect, useState } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useHold } from "../keen/useHold.ts";
import { spellingsOf } from "../private/spellings.ts";
import type { PrivateStore, Secret } from "../private/store.ts";

const NO_SECRET: Secret = { has: false, word: null };
const RELEASES = ["onPointerUp", "onPointerCancel", "onPointerLeave", "onBlur", "onKeyUp"] as const;

/** Shows the word only while it is held for 2 seconds, and hides it the moment it is released. */
function HoldReveal({ words, onReleased }: Readonly<{ words: readonly string[]; onReleased: () => void }>) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  const { handlers } = useHold(() => setShown(true));
  const wrapped = { ...handlers };
  for (const name of RELEASES) {
    const original = handlers[name] as (event: never) => void;
    (wrapped as Record<string, unknown>)[name] = (event: never) => {
      original(event);
      if (shown) onReleased();
    };
  }
  return (
    <div className="flex flex-col gap-3">
      <button type="button" {...wrapped} className="station-button touch-none select-none">
        {t("setup.secret.reveal")}
      </button>
      {shown ? words.map((word) => <p key={word} className="station-secret-input font-semibold">{word}</p>) : null}
    </div>
  );
}

function RevealWord({ words }: Readonly<{ words: readonly string[] }>) {
  const [round, setRound] = useState(0);
  return <HoldReveal key={round} words={words} onReleased={() => setRound((n) => n + 1)} />;
}

/** The secret word in Settings: hidden, shown only during a 2 s hold, and deletable. */
export function SecretWordSettings({ store }: Readonly<{ store: PrivateStore }>) {
  const { t } = useI18n();
  const [secret, setSecret] = useState<Secret>(NO_SECRET);
  useEffect(() => {
    void store.getSecret().then(setSecret, () => setSecret(NO_SECRET));
  }, [store]);
  const remove = async (): Promise<void> => {
    await store.putSecret(NO_SECRET);
    setSecret(NO_SECRET);
  };
  if (!secret.has) return <p>{t("setup.secret.empty")}</p>;
  return (
    <div className="flex flex-col gap-3">
      <p>{secret.word === null ? t("setup.secret.have_hidden") : t("setup.secret.hidden")}</p>
      {secret.word === null ? null : <RevealWord words={spellingsOf(secret)} />}
      <button type="button" onClick={() => void remove()} className="station-secondary">
        {t("setup.secret.delete")}
      </button>
    </div>
  );
}
