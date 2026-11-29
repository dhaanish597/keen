import { useState } from "react";
import type { GuardianSummary } from "@keen/engine/switchboard";
import { Family } from "../art/index.ts";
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
      <li className="plate flex flex-col gap-3">
        <span className="flex items-center gap-3 text-[22px] font-bold"><Family size={40} />{text}</span>
        <button type="button" onClick={() => setAsking(true)} className="plate plate-button">
          {t("setup.pair.unpair")}
        </button>
      </li>
    );
  }
  return (
    <li className="plate flex flex-col gap-3">
      <span className="flex items-center gap-3 text-[22px] font-bold"><Family size={40} />{text}</span>
      <p role="alert">{t("setup.pair.unpair_confirm")}</p>
      <button type="button" onClick={() => void props.onUnpair(guardian.gid).then(() => setAsking(false))} className="btn-plate plate-danger w-full">
        {t("setup.pair.unpair_yes")}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="plate plate-button">
        {t("setup.pair.unpair_no")}
      </button>
    </li>
  );
}
