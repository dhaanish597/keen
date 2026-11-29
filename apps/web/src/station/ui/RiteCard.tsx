import type { Stage } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
/** One calm line the user can say aloud, for stages 1 to 4 (stage 5 is the keen card). */
export function RiteCard({ stage }: Readonly<{ stage: Stage }>) {
  const { t } = useI18n();
  if (stage < 1 || stage > 4) return null;
  return (
    <section aria-label={t("station.rite.title")} className="flex flex-col gap-1 border-l-8 border-current pl-4">
      <p className="opacity-80">{t("station.rite.title")}</p>
      <p className="text-[28px] font-bold leading-snug">{t(`rite.${stage}`)}</p>
    </section>
  );
}
