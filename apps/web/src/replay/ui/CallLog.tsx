import { ENGINE_CONFIG, type DemoScript } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { pressureSpans } from "../../seance/core/pressure-spans.ts";
import type { ShownTurn } from "../scripted-source.ts";
export type CallLogProps = Readonly<{ turns: readonly ShownTurn[]; script: DemoScript; /** From stage 4 the pushing phrase is underlined (display only). */ underline: boolean }>;
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
function Text({ text, id, at, underline }: Readonly<{ text: string; id: string; at: number; underline: boolean }>) {
  const { t } = useI18n();
  const span = underline ? pressureSpans({ id, t: at, text }, ENGINE_CONFIG)[0] : undefined;
  if (span === undefined) return <>{text}</>;
  return (
    <>
      {text.slice(0, span.start)}
      <mark className="replay-pressure">{text.slice(span.start, span.end)}</mark>
      <span className="sr-only"> ({t("seance.transcript.pressure")})</span>
      {text.slice(span.end)}
    </>
  );
}
/** The call as a telegram tape: one strip per turn with its time in the call, newest at the bottom. */
export function CallLog({ turns, script, underline }: CallLogProps) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="replay-call" className="flex flex-col gap-2">
      <h2 id="replay-call" className="font-heading text-3xl font-bold">{t("replay.call.title")}</h2>
      <ol lang={script.lang} className="flex max-h-[28rem] flex-col gap-3 overflow-y-auto pr-1" tabIndex={0} aria-labelledby="replay-call">
        {turns.map((turn) => {
          const at = script.turns[turn.index]?.t ?? 0;
          return (
            <li key={turn.index} data-speaker={turn.speaker} className={`telegram !normal-case !tracking-normal ${turn.speaker === "caller" ? "" : "ml-6"}`} style={{ fontFamily: "var(--font-body)" }}>
              <span className="mr-2 inline-block rounded bg-ink px-2 font-mono text-base font-bold tabular-nums text-plate">{clock(at)}</span>
              <span className="mr-2 font-extrabold">{t(`replay.turn.${turn.speaker}`)}:</span>
              <span className="text-xl"><Text text={turn.text} id={`call-${turn.index}`} at={at} underline={underline && turn.speaker === "caller"} /></span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
