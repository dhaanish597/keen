// The order a script moved through the five stages (lane Y): a stage that appeared is its pictogram with
// the step number under it; a stage that did not is a dashed empty ring. Decorative: the same facts are
// written as text in the card's "More" part, so this is aria-hidden.
import type { Stage } from "@keen/engine";
import { StagePictogram } from "./StagePictogram.tsx";
import { ArtSvg } from "./svg.tsx";
import { LINE } from "./tone.ts";

const STAGES: readonly Stage[] = [1, 2, 3, 4, 5];
const SIZE = 40;

function EmptyRing() {
  return (
    <ArtSvg viewBox="0 0 64 64" size={SIZE} strokeWidth={3.5} className="h-auto w-full max-w-10">
      <circle cx="32" cy="32" r="29" stroke={LINE} strokeDasharray="6 6" />
    </ArtSvg>
  );
}

export type TrailStripProps = Readonly<{ trail: readonly number[] }>;

export function TrailStrip({ trail }: TrailStripProps) {
  return (
    <div aria-hidden="true" className="grid max-w-72 grid-cols-5 gap-1" data-trail={trail.join(",")}>
      {STAGES.map((stage) => {
        const at = trail.indexOf(stage);
        return (
          <span key={stage} className="flex min-w-0 flex-col items-center">
            {at < 0 ? <EmptyRing /> : <StagePictogram stage={stage} size={SIZE} className="h-auto w-full max-w-10" />}
            <span className="font-mono text-base font-bold leading-6">{at < 0 ? "" : at + 1}</span>
          </span>
        );
      })}
    </div>
  );
}
