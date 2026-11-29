// An Edmondson card ticket: a colour band by tone, punch notches at the side, a serial number in the mono
// face and a row of punched holes (one per stage passed, for example). Children are the ticket's content.
import type { ComponentPropsWithoutRef, CSSProperties } from "react";
import { CREAM, INK, toneColour, type Tone } from "./tone.ts";
export type TollTicketProps = ComponentPropsWithoutRef<"div"> & Readonly<{ tone?: Tone; serial?: string; holes?: number }>;
const MAX_HOLES = 5;
function Holes({ count }: Readonly<{ count: number }>) {
  const n = Math.max(0, Math.min(MAX_HOLES, Math.floor(count)));
  return (
    <svg aria-hidden="true" focusable="false" viewBox={`0 0 ${MAX_HOLES * 24} 24`} width={MAX_HOLES * 20} height="20" data-holes={n}>
      {Array.from({ length: MAX_HOLES }, (_, i) => (
        <circle key={i} cx={12 + i * 24} cy="12" r="8" fill={i < n ? CREAM : "none"} stroke={INK} strokeWidth={3} strokeDasharray={i < n ? undefined : "3 3"} />
      ))}
    </svg>
  );
}
export function TollTicket({ tone = "exchange", serial, holes = 0, className, children, style, ...rest }: TollTicketProps) {
  const vars = { "--ticket-tone": toneColour(tone), ...style } as CSSProperties;
  return (
    <div {...rest} className={`ticket${className ? ` ${className}` : ""}`} style={vars} data-tone={tone}>
      {children}
      {serial !== undefined || holes > 0 ? (
        <div className="mt-3 flex items-center justify-between gap-3 border-t-[3px] border-dashed border-ink pt-2">
          <span className="font-mono text-base font-bold tracking-wider">{serial}</span>
          <Holes count={holes} />
        </div>
      ) : null}
    </div>
  );
}
