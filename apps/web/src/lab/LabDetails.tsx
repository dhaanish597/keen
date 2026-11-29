import type { ReactNode } from "react";

/** A native disclosure on a white plate: a summary of at least 56 px with a turning chevron. */
export function LabDetails({ summary, children }: Readonly<{ summary: string; children: ReactNode }>) {
  return (
    <details className="group plate px-4! py-0!">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden" style={{ minHeight: 64 }}>
        {summary}
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 transition-transform duration-200 group-open:rotate-180">
          <path d="M5 9 L12 16 L19 9" />
        </svg>
      </summary>
      <div className="flex flex-col gap-3 pb-4">{children}</div>
    </details>
  );
}
