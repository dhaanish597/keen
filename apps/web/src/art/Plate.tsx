// An enamel plate frame: ink rim, ink edge underneath, four rivets and an optional chipped corner. The
// children are ordinary HTML laid on top. The classes live in theme/enamel.css.
import type { ComponentPropsWithoutRef } from "react";
import { INK, CREAM } from "./tone.ts";
export type PlateTone = "plate" | "exchange" | "teal" | "amber" | "rust" | "danger" | "safe" | "signal";
export type PlateProps = ComponentPropsWithoutRef<"div"> & Readonly<{ tone?: PlateTone; chipped?: boolean }>;
function Chip() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 28 28" width="28" height="28" className="absolute -right-[3px] -top-[3px]" strokeLinecap="round">
      <path d="M0 0 H28 V28 Z" fill={CREAM} stroke="none" />
      <path d="M0 0 L28 28" stroke={INK} strokeWidth={3} />
    </svg>
  );
}
export function Plate({ tone = "plate", chipped = false, className, children, ...rest }: PlateProps) {
  const classes = ["plate", tone === "plate" ? "" : `plate-${tone}`, "relative px-7", className ?? ""].filter(Boolean).join(" ");
  return (
    <div {...rest} className={classes} data-tone={tone}>
      <span aria-hidden="true" className="rivet left-2 top-2" />
      <span aria-hidden="true" className="rivet right-2 top-2" />
      <span aria-hidden="true" className="rivet bottom-2 left-2" />
      <span aria-hidden="true" className="rivet bottom-2 right-2" />
      {chipped ? <Chip /> : null}
      {children}
    </div>
  );
}
