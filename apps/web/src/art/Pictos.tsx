// Small icons for rows of the UI, 48 unit grid, 3.5 stroke, `currentColor` so a row sets the colour.
// Always used with a text label beside them, never alone (ui-design, Accessibility).
import type { ReactNode } from "react";
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { toneColour } from "./tone.ts";
function picto(drawing: ReactNode): (props: ArtProps) => ReactNode {
  return function Picto({ size = 32, title, className }: ArtProps) {
    return (
      <ArtSvg viewBox="0 0 48 48" size={size} title={title} className={className} strokeWidth={3.5}>
        <g stroke="currentColor">{drawing}</g>
      </ArtSvg>
    );
  };
}
const HANDSET = "M9 15 c0-3 2-5 5-5 l4 1 2 7 -4 3 c2 5 5 8 10 10 l3-4 7 2 1 4 c0 3-2 5-5 5 C23 38 10 27 9 15z";
export const Microphone = picto(<><rect x="17" y="5" width="14" height="23" rx="7" /><path d="M11 22 a13 13 0 0 0 26 0 M24 35 v8 M16 43 h16" /></>);
export const RedactionBar = picto(<><path d="M7 13 h34 M7 35 h22" /><rect x="7" y="20" width="34" height="9" rx="2" fill="currentColor" /></>);
export const Family = picto(<><circle cx="16" cy="13" r="6" /><path d="M5 40 v-7 a11 11 0 0 1 22 0 v7" /><circle cx="35" cy="20" r="5" /><path d="M29 40 v-5 a6 6 0 0 1 14 0 v5" /></>);
export const NoRecording = picto(<><rect x="5" y="12" width="38" height="24" rx="4" /><circle cx="16" cy="24" r="4" /><circle cx="32" cy="24" r="4" /><path d="M7 43 L41 5" stroke={toneColour("danger")} strokeWidth={5} /></>);
export const Law = picto(<><g transform="rotate(-35 24 20)"><rect x="11" y="7" width="26" height="12" rx="3" /><path d="M24 19 v22" /></g><path d="M7 43 h22" /></>);
export const PhoneHandset = picto(<path d={HANDSET} />);
export const Globe = picto(<><circle cx="24" cy="24" r="18" /><ellipse cx="24" cy="24" rx="8" ry="18" /><path d="M6 24 h36 M9 14 h30 M9 34 h30" /></>);
export const BankCard = picto(<><rect x="4" y="10" width="40" height="28" rx="4" /><rect x="4" y="17" width="40" height="7" fill="currentColor" /><path d="M10 32 h10" /></>);
export const Telegram = picto(<><rect x="8" y="6" width="32" height="36" rx="3" /><path d="M8 14 h32" strokeDasharray="3 4" /><path d="M14 23 h20 M14 30 h20 M14 36 h10" /></>);
export const Ticket = picto(<><rect x="4" y="11" width="40" height="26" rx="4" /><path d="M14 11 v26" strokeDasharray="3 4" /><circle cx="33" cy="24" r="4" /></>);
export const GhostCaller = picto(<><path d="M12 28 c0-3 2-4 4-4 l3 1 1 5 -3 2 c1 3 3 5 6 6 l2-3 5 1 1 3 c0 2-1 4-3 4 C19 43 12 37 12 28z" /><path d="M5 12 q4-5 8 0 t8 0 t8 0 t8 0 M9 20 q4-5 8 0 t8 0 t8 0" opacity="0.6" /></>);
export const Gear = picto(<><path fillRule="evenodd" fill="currentColor" d="M24 12a12 12 0 1 0 0 24 12 12 0 1 0 0-24zm0 7a5 5 0 1 1 0 10 5 5 0 1 1 0-10z" />{[0, 45, 90, 135].map((a) => <path key={a} d="M24 3 v8 M24 37 v8" transform={`rotate(${a} 24 24)`} strokeWidth={6} />)}</>);
export const Speaker = picto(<><path d="M6 18 h8 l11-9 v30 l-11-9 h-8z" /><path d="M32 17 a10 10 0 0 1 0 14 M37 11 a17 17 0 0 1 0 26" /></>);
/** Two speech bubbles: a small Devanagari "अ" bubble behind a large Latin "A" one. Drawn as paths, so it is the same at 24, 32 and 44 px. */
export const Language = picto(
  <>
    <path d="M22 20 h20 a3 3 0 0 1 3 3 v16 a3 3 0 0 1 -3 3 h-2 l2 4 -8 -4 h-12 a3 3 0 0 1 -3 -3 v-16 a3 3 0 0 1 3 -3z" />
    <path d="M28 28 h13 M38 28 v10 M38 32 c-2 -2 -8 -1.5 -8 2 c0 3 6 3.5 8 1.5" strokeWidth={2.5} />
    <path d="M7 5 h19 a3 3 0 0 1 3 3 v14 a3 3 0 0 1 -3 3 h-13 l-6 6 v-6 h0 a3 3 0 0 1 -3 -3 v-14 a3 3 0 0 1 3 -3z" fill="var(--color-plate)" />
    <path d="M8.5 22.5 l8 -16 l8 16 M11.5 17 h10" strokeWidth={4} />
  </>,
);
