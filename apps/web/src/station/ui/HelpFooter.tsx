import { BankCard, Globe, PhoneHandset } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
const LINK_STYLE = { minHeight: 64 } as const;
const LINK_CLASS = "plate flex items-center gap-3 font-bold text-ink no-underline";
const ICON = "shrink-0 text-exchange";
/** Official help, on every station screen: 1930, the portal, and the bank advice, each a pictogram plate. */
export function HelpFooter({ compact = false }: Readonly<{ compact?: boolean }>) {
  const { t } = useI18n();
  return (
    <footer className={`flex gap-4 pt-3 ${compact ? "flex-row flex-wrap items-stretch" : "flex-col"}`}>
      <a href="tel:1930" className={LINK_CLASS} style={LINK_STYLE}>
        <span className={ICON}><PhoneHandset size={36} /></span>
        <span>{t("help.1930")}</span>
      </a>
      <a href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer" className={LINK_CLASS} style={LINK_STYLE}>
        <span className={ICON}><Globe size={36} /></span>
        <span>{t("help.portal")}</span>
      </a>
      <p className="plate flex items-center gap-3 font-bold" style={LINK_STYLE}>
        <span className={ICON}><BankCard size={36} /></span>
        <span>{t("help.bank")}</span>
      </p>
    </footer>
  );
}
