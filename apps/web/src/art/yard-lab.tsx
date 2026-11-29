// Art for /lab (lane Y): the patch cord with an arrowhead that joins one helper's plate to the next, and
// two tile pictograms. All drawn in the art kit's vocabulary (ink strokes, token colours).
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { INK, LINE, PLATE, SIGNAL, toneColour, type Tone } from "./tone.ts";

export type LadderArrowProps = ArtProps & Readonly<{ tone?: Tone }>;

/** A short cord from a jack on the left to an arrowhead on the right. Turn it with CSS for a vertical ladder. */
export function LadderArrow({ tone = "ink", size = 48, className }: LadderArrowProps) {
  return (
    <ArtSvg viewBox="0 0 48 48" size={size} className={className} strokeWidth={3.5}>
      <circle cx="7" cy="24" r="5" fill={LINE} />
      <path d="M10 24 H33" strokeWidth={11} />
      <path d="M10 24 H33" stroke={toneColour(tone)} strokeWidth={5} />
      <path d="M30 11 L45 24 L30 37z" fill={toneColour(tone)} />
    </ArtSvg>
  );
}

/** "Answers given": a speech bubble with a tick. */
export function AnswersPicto({ size = 40, className }: ArtProps) {
  return (
    <ArtSvg viewBox="0 0 48 48" size={size} className={className} strokeWidth={3.5}>
      <path d="M6 8 H42 V32 H22 L12 42 V32 H6z" fill={PLATE} />
      <path d="M15 20 l6 6 l12 -12" strokeWidth={4.5} />
    </ArtSvg>
  );
}

/** "Less help": a lamp that is only half lit. */
export function LessHelpPicto({ size = 40, className }: ArtProps) {
  return (
    <ArtSvg viewBox="0 0 48 48" size={size} className={className} strokeWidth={3.5}>
      <circle cx="24" cy="24" r="17" fill={PLATE} />
      <path d="M24 7 A17 17 0 0 1 24 41z" fill={SIGNAL} />
      <path d="M24 7 V41" />
      <circle cx="24" cy="24" r="17" stroke={INK} />
    </ArtSvg>
  );
}
