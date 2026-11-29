import type { CSSProperties } from "react";
import { Cord, Globe, JackLamp, Telegram, type LampState } from "../../art/index.ts";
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
  const seconds = `${1 / ring.hz}s`;
  return { animationDuration: seconds, animationIterationCount: ring.cycles, "--ring-s": seconds, "--ring-n": ring.cycles } as CSSProperties;
}
function lampState(jack: Jack, ringing: boolean): LampState {
  if (jack.joined) return "lit";
  return ringing ? "ringing" : "off";
}
/** One guardian's jack: its lamp, and a cord that is seated only once a séance page of theirs is open. */
function JackTile({ jack, ring, still }: Readonly<{ jack: Jack; ring: Props["ring"]; still: boolean }>) {
  const { t } = useI18n();
  const ringing = ring !== null && jack.channel === "seance" && !jack.joined;
  const Channel = jack.channel === "telegram" ? Telegram : Globe;
  return (
    <li className="flex items-center gap-4 rounded-lg border-[3px] border-ink bg-plate px-3 py-2" data-jack="">
      <span className="flex shrink-0 flex-col items-center">
        <span
          data-lamp-wrap="" {...(ringing ? { "data-ringing": "" } : {})} className="seance-jack"
          style={ringing && ring !== null ? ringStyle(ring) : undefined}
        >
          <JackLamp state={lampState(jack, ringing)} size={52} />
        </span>
        <span {...(jack.joined ? { "data-cord": "" } : {})} className={jack.joined && !still ? "seance-cord-plug" : undefined}>
          <Cord seated={jack.joined} size={52} />
        </span>
      </span>
      <span className="flex min-w-0 flex-col items-start gap-1">
        <span className="flex items-center gap-2 font-bold"><Channel size={32} className="shrink-0 text-exchange" />{t(`seance.jack.${jack.channel}`)}</span>
        {jack.self ? <span className="seance-small rounded-md border-[3px] border-ink bg-signal px-2 font-bold">{t("seance.jack.you")}</span> : null}
        <span className="text-muted">{t(stateKey(jack))}</span>
      </span>
    </li>
  );
}
/** The family on the board: one jack lamp and cord per guardian. Every state is also written as text. */
export function Switchboard({ jacks, ring, still }: Props) {
  const { t } = useI18n();
  if (jacks.length === 0) return null;
  return (
    <section aria-labelledby="seance-board-title" className="plate flex flex-col gap-3">
      <h2 id="seance-board-title">{t("seance.switchboard.title")}</h2>
      <ul className="flex flex-col gap-3">
        {jacks.slice(0, MAX_JACKS).map((jack) => <JackTile key={jack.gid} jack={jack} ring={ring} still={still} />)}
      </ul>
    </section>
  );
}
