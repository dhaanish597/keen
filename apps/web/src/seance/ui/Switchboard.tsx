import type { CSSProperties } from "react";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { Atmosphere } from "../core/atmosphere.ts";
import type { Jack } from "../core/seance-state.ts";
import "../seance.css";
const MAX_JACKS = 5;
type Props = Readonly<{ jacks: readonly Jack[]; ring: Atmosphere["ringJacks"]; still: boolean }>;
function stateKey(jack: Jack): string {
  if (jack.channel === "telegram") return "seance.jack.message";
  return jack.joined ? "seance.jack.joined" : "seance.jack.waiting";
}
function ringStyle(ring: NonNullable<Atmosphere["ringJacks"]>): CSSProperties {
  return { animationDuration: `${1 / ring.hz}s`, animationIterationCount: ring.cycles };
}
/** One jack lamp per guardian. A seated cord means a séance page is open; every state is also text. */
export function Switchboard({ jacks, ring, still }: Props) {
  const { t } = useI18n();
  if (jacks.length === 0) return null;
  return (
    <section aria-labelledby="seance-board-title" className="flex flex-col gap-3">
      <h2 id="seance-board-title" className="font-heading text-xl font-semibold">{t("seance.switchboard.title")}</h2>
      <ul className="flex flex-col gap-2">
        {jacks.slice(0, MAX_JACKS).map((jack) => {
          const ringing = ring !== null && jack.channel === "seance" && !jack.joined;
          return (
            <li key={jack.gid} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg">
              <span
                aria-hidden="true" data-jack="" {...(ringing ? { "data-ringing": "" } : {})}
                className={`h-5 w-5 shrink-0 rounded-full border-2 border-current ${jack.joined ? "bg-lamp [[data-calm=true]_&]:bg-amber-deep" : "bg-transparent"}${ringing ? " seance-ring" : ""}`}
                style={ringing && ring !== null ? ringStyle(ring) : undefined}
              />
              {jack.joined ? <span aria-hidden="true" data-cord="" className={`h-6 w-0 border-l-4 border-current${still ? "" : " seance-cord-plug"}`} /> : null}
              <span className="font-semibold">{t(`seance.jack.${jack.channel}`)}</span>
              {jack.self ? <span className="border-2 border-current px-1.5 text-sm font-semibold">{t("seance.jack.you")}</span> : null}
              <span className="ml-auto text-base opacity-80">{t(stateKey(jack))}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
