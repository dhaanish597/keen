import { useEffect, type MouseEvent } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
/** Gives the screen's `<main>` the id the link points at, now or as soon as a lazy route has drawn it. */
function useMainId(): void {
  useEffect(() => {
    const mark = (): boolean => {
      const main = document.querySelector("main");
      if (main === null) return false;
      if (main.id === "") main.id = "main";
      return true;
    };
    if (mark()) return;
    const observer = new MutationObserver(() => { if (mark()) observer.disconnect(); });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
}
/** The first thing Tab reaches on every route; it moves focus to the screen's main content (R4.5). */
export function SkipLink() {
  const { t } = useI18n();
  useMainId();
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
