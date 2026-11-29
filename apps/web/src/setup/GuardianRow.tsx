import { useState } from "react";
import type { GuardianSummary } from "@keen/engine/switchboard";
import { useI18n } from "../i18n/I18nProvider.tsx";
const TAGS = { en: "en-IN", hi: "hi-IN", ta: "ta-IN" } as const;

/** One paired family member with an Unpair button that asks once. Never a name: only the channel and the date. */
export function GuardianRow(props: Readonly<{ guardian: GuardianSummary; onUnpair: (gid: string) => Promise<void> }>) {
  const { t, lang } = useI18n();
  const [asking, setAsking] = useState(false);
  const { guardian } = props;
  const date = new Date(guardian.createdAt).toLocaleDateString(TAGS[lang], { day: "numeric", month: "short", year: "numeric" });
  const text = t("setup.pair.guardian", { channel: t(`setup.pair.channel.${guardian.channel}`), date });
  if (!asking) {
    return (
      <li className="flex flex-col gap-2">
        <span>{text}</span>
        <button type="button" onClick={() => setAsking(true)} className="station-secondary self-start">
          {t("setup.pair.unpair")}
        </button>
      </li>
    );
  }
  return (
    <li className="flex flex-col gap-2">
      <span>{text}</span>
      <p role="alert">{t("setup.pair.unpair_confirm")}</p>
      <button type="button" onClick={() => void props.onUnpair(guardian.gid).then(() => setAsking(false))} className="station-button">
        {t("setup.pair.unpair_yes")}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="station-secondary self-start">
        {t("setup.pair.unpair_no")}
      </button>
    </li>
  );
}
