// The one <svg> wrapper of the art kit: round caps, a decorative default (aria-hidden) and an optional
// `title` that turns the drawing into a labelled image. A drawing that carries state needs a text label
// beside it (ui-design, Visual rules 4); `title` is for the cases where the label is the drawing's own.
import type { ReactNode } from "react";
import { INK } from "./tone.ts";
export type ArtProps = Readonly<{
  /** Pixel size (a number) or any CSS length. Default depends on the drawing. */
  size?: number | string;
  /** Makes the drawing a labelled image instead of a decoration. */
  title?: string;
  className?: string;
}>;
type SvgData = Readonly<Record<`data-${string}`, string | undefined>>;
type Props = Readonly<{
  viewBox: string;
  width?: number | string;
  height?: number | string;
  strokeWidth?: number;
  data?: SvgData;
  children: ReactNode;
}> & ArtProps;
export function ArtSvg({ viewBox, width, height, size, strokeWidth = 4, title, className, data, children }: Props) {
  const labelled = title !== undefined && title !== "";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} width={width ?? size} height={height ?? size}
      fill="none" stroke={INK} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      className={className} focusable="false" {...(data ?? {})}
      {...(labelled ? { role: "img", "aria-label": title } : { "aria-hidden": true })}
    >
      {labelled ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}
