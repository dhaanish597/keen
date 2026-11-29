import { useI18n } from "../../i18n/I18nProvider.tsx";

const LINK_STYLE = { minHeight: 56 } as const;
const LINK_CLASS = "inline-flex items-center underline underline-offset-4";

/** Official help, on every station screen: 1930, the portal, and the bank advice. */
export function HelpFooter({ compact = false }: Readonly<{ compact?: boolean }>) {
  const { t } = useI18n();
  return (
    <footer className={`flex border-t border-current/30 pt-3 ${compact ? "flex-row flex-wrap items-center gap-x-4" : "flex-col gap-1"}`}>
      <a href="tel:1930" className={LINK_CLASS} style={LINK_STYLE}>
        {t("help.1930")}
      </a>
      <a
        href="https://cybercrime.gov.in"
        target="_blank"
        rel="noopener noreferrer"
        className={LINK_CLASS}
        style={LINK_STYLE}
      >
        {t("help.portal")}
      </a>
      <p>{t("help.bank")}</p>
    </footer>
  );
}
