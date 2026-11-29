import type { CSSProperties, ReactNode } from "react";
import type { Stage } from "@keen/engine";
import { useReducedMotion } from "../../hooks/useReducedMotion.ts";
import { useSettings } from "../../settings/SettingsProvider.tsx";
import { CALM_SCALE, borderColour, borderPx, motionFor, scaleFor } from "./escalation.ts";
import { HelpFooter } from "./HelpFooter.tsx";
export { CALM_SCALE };
export type StationFrameProps = Readonly<{
  children: ReactNode;
  /** The keen card brings its own footer. */
  footer?: boolean;
  /** The displayed stage: sets the border and, from stage 4, the text size. Setup screens use 0. */
  stage?: Stage;
}>;
/** The page every setup and station screen sits in: palette, sizes, risk border and the help footer. */
export function StationFrame({ children, footer = true, stage = 0 }: StationFrameProps) {
  const { settings } = useSettings();
  const reduced = useReducedMotion();
  const palette = settings.calm ? "bg-paper text-ink" : "bg-bakelite text-bone";
  const scale = { "--station-scale": scaleFor(settings.calm, stage) } as CSSProperties;
  const border: CSSProperties = { borderStyle: "solid", borderColor: borderColour(stage), borderWidth: borderPx(stage) };
  return (
    <div
      className={`station-text station-frame min-h-dvh ${palette}`}
      style={{ ...scale, ...border }}
      data-calm={settings.calm}
      data-stage={stage}
      data-motion={motionFor({ calm: settings.calm, reduced })}
    >
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col justify-between gap-6 p-5">
        <main className="flex flex-col gap-5">{children}</main>
        {footer ? <HelpFooter compact={stage >= 4} /> : null}
      </div>
    </div>
  );
}
