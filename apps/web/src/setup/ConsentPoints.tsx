import type { ReactNode } from "react";
import { Family, KeenMark, Law, Microphone, NoRecording, PhoneHandset, RedactionBar } from "../art/index.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
type Point = Readonly<{ short: string; full: string; icon: ReactNode }>;
const SIZE = 44;
const POINTS: readonly Point[] = [
  { short: "consent.short.speech", full: "consent.speech", icon: <Microphone size={SIZE} /> },
  { short: "consent.short.redacted", full: "consent.redacted", icon: <RedactionBar size={SIZE} /> },
  { short: "consent.short.family", full: "consent.family", icon: <Family size={SIZE} /> },
  { short: "consent.short.no_audio", full: "consent.no_audio", icon: <NoRecording size={SIZE} /> },
  { short: "consent.short.own_calls", full: "consent.own_calls", icon: <PhoneHandset size={SIZE} /> },
  { short: "consent.short.local_law", full: "consent.local_law", icon: <Law size={SIZE} /> },
  { short: "consent.short.not_legal", full: "consent.not_legal", icon: <KeenMark size={SIZE} /> },
];
/** One white plate per point: pictogram and a short line. The full sentences sit in "More about this". */
export function ConsentPoints() {
  const { t } = useI18n();
  return (
    <>
      <ul className="flex flex-col gap-3">
        {POINTS.map((point) => (
          <li key={point.short} data-testid="consent-point" className="plate flex items-center gap-4" style={{ padding: "0.5rem 1rem" }}>
            <span className="flex-none">{point.icon}</span>
            <span className="text-[22px] font-bold leading-snug">{t(point.short)}</span>
          </li>
        ))}
      </ul>
      <details className="plate group">
        <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 text-[22px] font-bold">
          {t("consent.more")}
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none group-open:rotate-180">
            <path d="M5 9 l7 7 7-7" />
          </svg>
        </summary>
        <ul className="mt-2 flex list-disc flex-col gap-3 pl-6">
          {POINTS.map((point) => (
            <li key={point.full}>{t(point.full)}</li>
          ))}
        </ul>
      </details>
    </>
  );
}
