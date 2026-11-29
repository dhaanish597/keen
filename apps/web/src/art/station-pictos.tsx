// Lane S pictograms (same 48 unit grid and 3.5 stroke as Pictos.tsx). Always used beside a text label.
import type { ReactNode } from "react";
import { ArtSvg, type ArtProps } from "./svg.tsx";
function picto(drawing: ReactNode): (props: ArtProps) => ReactNode {
  return function StationPicto({ size = 32, title, className }: ArtProps) {
    return (
      <ArtSvg viewBox="0 0 48 48" size={size} title={title} className={className} strokeWidth={3.5}>
        <g stroke="currentColor">{drawing}</g>
      </ArtSvg>
    );
  };
}
/** A ticket with a play triangle: "see a replay". */
export const PlayTicket = picto(<><rect x="4" y="11" width="40" height="26" rx="4" /><path d="M20 17 v14 l12-7z" fill="currentColor" /></>);
/** A tick: a chosen option or a true fact. */
export const Tick = picto(<path d="M8 25 l10 10 L40 11" strokeWidth={6} />);
/** A clock face for the length of a call. No hands move: it is a label, not a countdown. */
export const CallLength = picto(<><circle cx="24" cy="24" r="18" /><path d="M24 13 v11 l8 5" /></>);
/** A person: "for me". */
export const Person = picto(<><circle cx="24" cy="14" r="8" /><path d="M8 42 v-6 a16 14 0 0 1 32 0 v6" /></>);
/** A padlock: the secret word. */
export const Padlock = picto(<><rect x="9" y="21" width="30" height="21" rx="4" /><path d="M16 21 v-6 a8 8 0 0 1 16 0 v6" /><circle cx="24" cy="32" r="3" fill="currentColor" /></>);
/** A tape reel: the family message recording. */
export const Reel = picto(<><circle cx="24" cy="24" r="18" /><circle cx="24" cy="24" r="4" fill="currentColor" /><circle cx="24" cy="12" r="3" /><circle cx="13.6" cy="30" r="3" /><circle cx="34.4" cy="30" r="3" /></>);
/** A name tag: the station nickname. */
export const NameTag = picto(<><rect x="5" y="9" width="38" height="30" rx="4" /><circle cx="17" cy="21" r="4" /><path d="M10 33 a7 5 0 0 1 14 0 M28 20 h10 M28 27 h8" /></>);
/** A phone seen from the front: "checking on this device only". */
export const Device = picto(<><rect x="12" y="4" width="24" height="40" rx="5" /><path d="M21 38 h6" /></>);
/** A square: stop. */
export const StopSquare = picto(<rect x="10" y="10" width="28" height="28" rx="5" fill="currentColor" />);
