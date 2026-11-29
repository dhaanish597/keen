import type { MouseEvent } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
/** The first thing Tab reaches on every route; it moves focus to the screen's main content (R4.5). */
export function SkipLink() {
  const { t } = useI18n();
  const onClick = (event: MouseEvent<HTMLAnchorElement>): void => {
    const main = document.querySelector("main");
    if (main === null) return;
    event.preventDefault();
    if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
    main.focus();
  };
  return (
    <a href="#main" onClick={onClick} className="skip-link">
      {t("a11y.skip")}
    </a>
  );
}
