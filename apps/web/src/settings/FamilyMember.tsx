import { useState } from "react";
import type { GuardianSummary } from "@keen/engine/switchboard";
import { Globe, Telegram } from "../art/index.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";

const TAGS = { en: "en-IN", hi: "hi-IN", ta: "ta-IN" } as const;
const SECONDARY = "btn-plate bg-plate text-ink";

/** One paired family member with an Unpair plate that asks once. Never a name: only the channel and the date. */
export function FamilyMember(props: Readonly<{ guardian: GuardianSummary; onUnpair: (gid: string) => Promise<void> }>) {
  const { t, lang } = useI18n();
  const [asking, setAsking] = useState(false);
  const { guardian } = props;
  const date = new Date(guardian.createdAt).toLocaleDateString(TAGS[lang], { day: "numeric", month: "short", year: "numeric" });
  const text = t("setup.pair.guardian", { channel: t(`setup.pair.channel.${guardian.channel}`), date });
  const Picto = guardian.channel === "telegram" ? Telegram : Globe;
  return (
    <li className="flex flex-col gap-3 rounded-xl border-[3px] border-ink bg-cream p-3">
      <span className="flex items-center gap-3 font-bold">
        <Picto size={40} className="shrink-0 text-exchange" />
        <span className="min-w-0">{text}</span>
      </span>
      {asking ? (
        <>
          <p role="alert">{t("setup.pair.unpair_confirm")}</p>
          <button type="button" onClick={() => void props.onUnpair(guardian.gid).then(() => setAsking(false))} className="btn-plate plate-danger">
            {t("setup.pair.unpair_yes")}
          </button>
          <button type="button" onClick={() => setAsking(false)} className={SECONDARY}>{t("setup.pair.unpair_no")}</button>
        </>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className={SECONDARY}>{t("setup.pair.unpair")}</button>
      )}
    </li>
  );
}
