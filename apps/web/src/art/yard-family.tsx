// One pictogram per script family for the Graveyard (lane Y), on the same 48 unit grid and 3.5 stroke as
// the art kit's pictos, drawn in `currentColor`. Always printed with the family's name beside it.
import type { FamilyGuess } from "@keen/engine";
import type { ReactNode } from "react";
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { SIGNAL, toneColour } from "./tone.ts";

const DRAWINGS: Readonly<Record<FamilyGuess, ReactNode>> = {
  // Handcuffs: two rings joined by a short chain.
  digital_arrest: (
    <>
      <circle cx="14" cy="30" r="9" />
      <circle cx="34" cy="30" r="9" />
      <path d="M23 30 h2 M14 21 V10 h8 M34 21 V10 h-8" />
    </>
  ),
  // A parcel with its tape and a label.
  courier_customs: (
    <>
      <path d="M6 15 L24 7 L42 15 V35 L24 43 L6 35z" />
      <path d="M6 15 L24 23 L42 15 M24 23 V43" />
      <path d="M15 11 L33 19" strokeWidth={5} />
    </>
  ),
  // A bank card with a tick.
  bank_kyc: (
    <>
      <rect x="4" y="10" width="40" height="28" rx="4" />
      <path d="M4 18 H44" />
      <path d="M14 29 l5 5 l11 -11" strokeWidth={4.5} />
    </>
  ),
  // Bars that rise, with an arrow.
  investment_group: (
    <>
      <path d="M6 42 H42" />
      <rect x="9" y="30" width="8" height="12" fill="currentColor" />
      <rect x="20" y="22" width="8" height="20" fill="currentColor" />
      <rect x="31" y="14" width="8" height="28" fill="currentColor" />
      <path d="M8 18 L20 8 L26 12 L40 4 M33 4 H40 V11" />
    </>
  ),
  // A lightning bolt in a bulb.
  electricity: (
    <>
      <path d="M24 4 a14 14 0 0 1 8 25 v6 H16 v-6 A14 14 0 0 1 24 4z" />
      <path d="M17 41 H31 M20 45 H28" />
      <path d="M26 10 L19 22 H27 L22 31" strokeWidth={4} stroke={SIGNAL} />
    </>
  ),
  // A person with a speech bubble that says "!".
  relative_emergency: (
    <>
      <circle cx="15" cy="17" r="7" />
      <path d="M4 42 v-6 a11 11 0 0 1 22 0 v6" />
      <path d="M26 6 H44 V22 H35 L29 28 V22 H26z" />
      <path d="M35 10 v6 M35 19 v0.5" strokeWidth={4.5} />
    </>
  ),
  // A screen with a pointer arrow: someone else at the controls.
  tech_support: (
    <>
      <rect x="4" y="7" width="40" height="27" rx="3" />
      <path d="M16 42 H32 M24 34 V42" />
      <path d="M18 14 L18 28 L22 24 L26 31 L29 29 L25 23 L31 23z" fill="currentColor" strokeWidth={2.5} />
    </>
  ),
  // A briefcase.
  job_task: (
    <>
      <rect x="4" y="14" width="40" height="27" rx="4" />
      <path d="M17 14 V9 a2 2 0 0 1 2 -2 H29 a2 2 0 0 1 2 2 V14 M4 26 H44" />
      <rect x="21" y="23" width="6" height="7" fill="currentColor" />
    </>
  ),
  // A dashed ticket with a question mark.
  unknown: (
    <>
      <rect x="4" y="11" width="40" height="26" rx="4" strokeDasharray="5 5" />
      <path d="M19 20 a5 5 0 1 1 7 4.5 c-2 1 -2 2 -2 4 M24 33 v0.5" strokeWidth={4.5} />
    </>
  ),
};

export type FamilyGlyphProps = ArtProps & Readonly<{ family: FamilyGuess }>;

/** The family's pictogram, ink on a transparent ground. */
export function FamilyGlyph({ family, size = 56, title, className }: FamilyGlyphProps) {
  return (
    <ArtSvg viewBox="0 0 48 48" size={size} title={title} className={className} strokeWidth={3.5} data={{ "data-family": family }}>
      <g stroke="currentColor">{DRAWINGS[family]}</g>
    </ArtSvg>
  );
}

/** The same pictogram on a round enamel plate in a stage tone, for a ticket's head. */
export function FamilyRoundel({ family, tone, size = 64 }: Readonly<{ family: FamilyGuess; tone: Parameters<typeof toneColour>[0]; size?: number }>) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full border-[3px] border-ink bg-plate text-ink"
      style={{ width: size, height: size, boxShadow: `inset 0 0 0 4px ${toneColour(tone)}` }}
    >
      <FamilyGlyph family={family} size={size * 0.62} />
    </span>
  );
}
