import type { CSSProperties, ReactNode } from "react";
import { useSettings } from "../../settings/SettingsProvider.tsx";
import { HelpFooter } from "./HelpFooter.tsx";

/** Calm mode ("Day Exchange") adds 25% to every station size. */
export const CALM_SCALE = 1.25;

/** The page every setup and station screen sits in: palette, sizes and the help footer. The keen card brings its own footer. */
export function StationFrame({ children, footer = true }: Readonly<{ children: ReactNode; footer?: boolean }>) {
  const { settings } = useSettings();
  const palette = settings.calm ? "bg-paper text-ink" : "bg-bakelite text-bone";
  const scale = { "--station-scale": settings.calm ? CALM_SCALE : 1 } as CSSProperties;
  return (
    <div className={`station-text min-h-dvh ${palette}`} style={scale} data-calm={settings.calm}>
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col justify-between gap-6 p-5">
        <main className="flex flex-col gap-5">{children}</main>
        {footer ? <HelpFooter /> : null}
      </div>
    </div>
  );
}
