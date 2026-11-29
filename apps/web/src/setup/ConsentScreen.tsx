import { useEffect, useRef, type ReactNode } from "react";
import { ConsentHero } from "../art/station-consent-hero.tsx";
import { PlayTicket } from "../art/station-pictos.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { StationFrame } from "../station/ui/StationFrame.tsx";
import { browserLang, consentRecord, needsConsent } from "./consent.ts";
import { ConsentPoints } from "./ConsentPoints.tsx";
import { LanguagePlates } from "./LanguagePlates.tsx";

/** What Keen does with the call, said before the microphone is ever requested. */
export function ConsentScreen({ onAgree }: Readonly<{ onAgree: () => void }>) {
  const { t } = useI18n();
  const { update } = useSettings();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <StationFrame>
      <h1 ref={heading} tabIndex={-1} className="font-heading text-[40px] font-semibold leading-tight outline-none focus-visible:shadow-none">
        {t("consent.title")}
      </h1>
      <ConsentHero className="mx-auto max-w-sm" />
      <LanguagePlates label={t("consent.language")} onChoose={(lang) => update({ lang })} />
      <ConsentPoints />
      <button type="button" onClick={onAgree} className="btn-plate w-full" style={{ minHeight: 64 }}>
        {t("consent.agree")}
      </button>
      <a href="/replay" className="plate flex items-center justify-center gap-3 text-[24px] font-bold" style={{ minHeight: 64 }}>
        <PlayTicket size={36} />
        {t("replay.link")}
      </a>
    </StationFrame>
  );
}
/** Shows the consent screen until the current version is agreed; children never mount before that. */
export function ConsentGate({ children }: Readonly<{ children: ReactNode }>) {
  const { settings, update } = useSettings();
  const firstRun = settings.consent === null;
  // D52: before the first consent the screen follows the browser's language. The choice stays free.
  useEffect(() => {
    if (firstRun) update({ lang: browserLang(navigator.languages ?? [navigator.language]) });
    // Only on the first visit: a later change of language is the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!needsConsent(settings.consent)) return <>{children}</>;
  return <ConsentScreen onAgree={() => update({ consent: consentRecord(new Date()) })} />;
}
