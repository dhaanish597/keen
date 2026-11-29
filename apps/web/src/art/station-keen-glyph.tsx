// The stage-5 pictogram for the mourning card: the open hand over a coin, white on an ink disc.
// The card stays calm, so it is not the danger red of the live meter (ui-design: Escalation, stage 5).
import { StageGlyph } from "./stage-glyphs.tsx";
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { INK } from "./tone.ts";
export function KeenGlyph({ size = 88, className }: ArtProps) {
  return (
    <ArtSvg viewBox="0 0 64 64" size={size} className={className} data={{ "data-stage": "5" }}>
      <circle cx="32" cy="32" r="29.5" fill={INK} strokeWidth={3.5} />
      <StageGlyph stage={5} />
    </ArtSvg>
  );
}
