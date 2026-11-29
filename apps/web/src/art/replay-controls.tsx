// Lane R art: the four control icons of a Replay run. 24 unit grid, currentColor, so a .btn-plate sets the
// colour. Always beside a text label ("Play", "Pause"), so they are decoration.
import type { ReactNode } from "react";
import { ArtSvg, type ArtProps } from "./svg.tsx";

function icon(drawing: ReactNode): (props: ArtProps) => ReactNode {
  return function Icon({ size = 28, className }: ArtProps) {
    return (
      <ArtSvg viewBox="0 0 24 24" size={size} className={className} strokeWidth={2.5}>
        <g stroke="currentColor" fill="currentColor">{drawing}</g>
      </ArtSvg>
    );
  };
}

export const PlayIcon = icon(<path d="M6 3.5 L20 12 L6 20.5 Z" />);
export const PauseIcon = icon(<><rect x="5" y="4" width="5" height="16" rx="1" /><rect x="14" y="4" width="5" height="16" rx="1" /></>);
export const StopIcon = icon(<rect x="5" y="5" width="14" height="14" rx="2" />);
export const RestartIcon = icon(<g fill="none"><path d="M4.5 12 a7.5 7.5 0 1 0 2.4-5.5" /><path d="M4 3.5 V8.5 H9" /></g>);
