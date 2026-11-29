import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { StationFrame } from "../station/ui/StationFrame.tsx";
import { browserLang, consentRecord, needsConsent } from "./consent.ts";
import type { Lang } from "@keen/engine";

const STATEMENTS = [
  "consent.speech",
  "consent.redacted",
  "consent.family",
  "consent.no_audio",
  "consent.own_calls",
  "consent.local_law",
  "consent.not_legal",
] as const;

const LANGS: readonly Lang[] = ["en", "hi", "ta"];
function LanguageChoice() {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  return (
    <div role="group" aria-label={t("consent.language")} className="flex flex-wrap gap-3">
      {LANGS.map((lang) => (
        <button
          key={lang}
          type="button"
          lang={lang}
          aria-pressed={settings.lang === lang}
          onClick={() => update({ lang })}
          className="station-secondary"
          style={{ minHeight: 56, fontWeight: settings.lang === lang ? 700 : 400 }}
        >
          {t(`setup.language.${lang}`)}
        </button>
      ))}
    </div>
  );
}
/** What Keen does with the call, said before the microphone is ever requested. */
export function ConsentScreen({ onAgree }: Readonly<{ onAgree: () => void }>) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <StationFrame>
      <h1 ref={heading} tabIndex={-1} className="font-heading text-[32px] font-semibold outline-none">
        {t("consent.title")}
      </h1>
      <LanguageChoice />
      <ul className="flex list-disc flex-col gap-3 pl-6">
        {STATEMENTS.map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ul>
      <button type="button" onClick={onAgree} className="station-button" style={{ minHeight: 56 }}>
        {t("consent.agree")}
      </button>
      <a href="/replay" className="station-secondary inline-flex items-center self-start">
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
