import { KeenMark, KeenWordmark } from "../art/index.ts";
import type { Route } from "../routes.ts";
/** The station and the séance must not be left by a stray tap on the logo, so there the brand is not a link. */
const STAYS_PUT: readonly Route[] = ["station", "seance"];
/** The bright bar at the top of every route: the Keen mark and wordmark, 64 px tall, an ink rule beneath. */
export function AppChromeHeader({ route }: Readonly<{ route: Route }>) {
  const brand = (
    <>
      <KeenMark size={44} />
      <KeenWordmark size={32} />
    </>
  );
  const classes = "flex items-center gap-3 text-ink no-underline";
  return (
    <header className="app-header border-b-[3px] border-ink bg-plate px-4" style={{ minHeight: 64 }}>
      <div className="flex w-full items-center" style={{ minHeight: 61 }}>
        {STAYS_PUT.includes(route) ? <div className={classes}>{brand}</div> : <a href="/" className={classes} style={{ minHeight: 56 }}>{brand}</a>}
      </div>
    </header>
  );
}
