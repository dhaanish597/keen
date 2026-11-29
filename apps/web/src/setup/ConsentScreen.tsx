import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { StationFrame } from "../station/ui/StationFrame.tsx";
import { consentRecord, needsConsent } from "./consent.ts";

const STATEMENTS = [
  "consent.speech",
  "consent.redacted",
  "consent.no_audio",
  "consent.own_calls",
  "consent.local_law",
  "consent.not_legal",
] as const;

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
      <ul className="flex list-disc flex-col gap-3 pl-6">
        {STATEMENTS.map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ul>
      <button type="button" onClick={onAgree} className="station-button" style={{ minHeight: 56 }}>
        {t("consent.agree")}
      </button>
    </StationFrame>
  );
}

/** Shows the consent screen until the current version is agreed; children never mount before that. */
export function ConsentGate({ children }: Readonly<{ children: ReactNode }>) {
  const { settings, update } = useSettings();
  if (!needsConsent(settings.consent)) return <>{children}</>;
  return <ConsentScreen onAgree={() => update({ consent: consentRecord(new Date()) })} />;
}
