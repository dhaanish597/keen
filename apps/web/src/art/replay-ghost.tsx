// Lane R art for Rehearsal: the ghost caller drawn large (a handset on its cradle under a soft veil, with
// ringing lines either side), plus two small pictos for the practice choices. Flat fills from the tokens.
import type { ReactNode } from "react";
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { INK, LINE, PLATE, SIGNAL, toneColour } from "./tone.ts";

const HANDSET = "M9 15 c0-3 2-5 5-5 l4 1 2 7 -4 3 c2 5 5 8 10 10 l3-4 7 2 1 4 c0 3-2 5-5 5 C23 38 10 27 9 15z";

/** A telephone handset resting on its cradle, a veil over it, and ringing lines. 240 x 180 units. */
export function GhostCallerHero({ size, title, className }: ArtProps) {
  return (
    <ArtSvg viewBox="0 0 240 180" width={size ?? "100%"} height={typeof size === "number" ? (size * 3) / 4 : undefined} title={title} className={className} data={{ "data-hero": "ghost" }}>
      <path d="M26 70 q-10 20 0 40 M12 58 q-18 32 0 64" opacity="0.55" />
      <path d="M214 70 q10 20 0 40 M228 58 q18 32 0 64" opacity="0.55" />
      <rect x="44" y="132" width="152" height="34" rx="12" fill={INK} />
      <rect x="44" y="126" width="152" height="34" rx="12" fill={toneColour("exchange")} />
      <rect x="64" y="112" width="22" height="20" rx="5" fill={LINE} />
      <rect x="154" y="112" width="22" height="20" rx="5" fill={LINE} />
      <g transform="translate(46 10) scale(3.3)"><path d={HANDSET} fill={toneColour("exchange")} strokeWidth={1.8} /></g>
      <path d="M54 30 q66 -34 132 0 l10 108 q-12 14 -22 0 q-12 14 -24 0 q-12 14 -24 0 q-12 14 -24 0 q-12 14 -24 0 q-12 14 -22 0 z" fill={PLATE} opacity="0.6" strokeDasharray="7 6" />
      <circle cx="100" cy="64" r="7" fill={INK} stroke="none" />
      <circle cx="140" cy="64" r="7" fill={INK} stroke="none" />
      <ellipse cx="120" cy="92" rx="9" ry="12" fill={INK} stroke="none" />
      <circle cx="198" cy="30" r="9" fill={SIGNAL} />
    </ArtSvg>
  );
}

function icon(drawing: ReactNode): (props: ArtProps) => ReactNode {
  return function Icon({ size = 40, className }: ArtProps) {
    return (
      <ArtSvg viewBox="0 0 48 48" size={size} className={className} strokeWidth={3.5}>
        <g stroke="currentColor">{drawing}</g>
      </ArtSvg>
    );
  };
}

/** A speech bubble with dots: carrying on talking. */
export const Bubble = icon(<><path d="M6 10 h36 a3 3 0 0 1 3 3 v18 a3 3 0 0 1 -3 3 H22 l-9 8 v-8 H6 a3 3 0 0 1 -3 -3 V13 a3 3 0 0 1 3 -3 z" /><path d="M14 22 h0.1 M24 22 h0.1 M34 22 h0.1" strokeWidth={6} /></>);
/** A shield with a tick: the calm line. */
export const Shield = icon(<><path d="M24 4 L41 10 V24 c0 10 -7 16 -17 20 C14 40 7 34 7 24 V10 z" /><path d="M16 24 l6 6 l11 -12" /></>);
