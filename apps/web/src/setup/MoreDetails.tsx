import type { ReactNode } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
/** A long explanation behind a native disclosure with a big summary target. */
export function MoreDetails({ children }: Readonly<{ children: ReactNode }>) {
  const { t } = useI18n();
  return (
    <details className="plate group">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 text-[22px] font-bold">
        {t("consent.more")}
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="flex-none group-open:rotate-180">
          <path d="M5 9 l7 7 7-7" />
        </svg>
      </summary>
      <p className="mt-2">{children}</p>
    </details>
  );
}
