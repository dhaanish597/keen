import type { ReactNode } from "react";
import { BankCard, Globe, PhoneHandset } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
const LINK_STYLE = { minHeight: 64 } as const;
const ICON = "shrink-0 text-exchange";
const HALF = "plate flex min-w-0 flex-col items-center justify-center gap-1 px-2 py-2 text-center font-bold text-ink no-underline";
/** The full sentence stays the accessible name; the short, big lettering is what a glance reads. */
function Said({ full }: Readonly<{ full: string }>) {
  return <span className="sr-only">{full}</span>;
}
function Half({ children }: Readonly<{ children: ReactNode }>) {
  return <span className="flex min-w-0 flex-col items-center gap-1" aria-hidden="true">{children}</span>;
}
/**
 * Official help on every station screen, kept small: 1930 as one wide plate, the portal and the bank
 * advice as two half plates. Each is a pictogram plate with a short label; the full sentence is the name.
 */
export function HelpFooter() {
  const { t } = useI18n();
  return (
    <footer className="flex flex-col gap-3 pt-2">
      <a href="tel:1930" className="plate flex items-center gap-4 font-bold text-ink no-underline" style={LINK_STYLE}>
        <span className={ICON}><PhoneHandset size={40} /></span>
        <Said full={t("help.1930")} />
        <span className="flex flex-col leading-tight" aria-hidden="true">
          <span className="fs-18 text-muted">{t("help.1930.label")}</span>
          <span className="fs-28">{t("help.1930.short")}</span>
        </span>
      </a>
      <div className="grid grid-cols-2 gap-3">
        <a href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer" className={HALF} style={LINK_STYLE}>
          <span className={ICON}><Globe size={32} /></span>
          <Said full={t("help.portal")} />
          <Half>
            <span className="fs-18">{t("help.portal.short")}</span>
            <span className="fs-18 text-exchange [overflow-wrap:normal] [word-break:keep-all]">cybercrime.<wbr />gov.in</span>
          </Half>
        </a>
        <p className={HALF} style={LINK_STYLE}>
          <span className={ICON}><BankCard size={32} /></span>
          <Said full={t("help.bank")} />
          <Half><span className="fs-18">{t("help.bank.short")}</span></Half>
        </p>
      </div>
    </footer>
  );
}
