import { ENGINE_CONFIG } from "@keen/engine";
import { useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { pressureSpans } from "../core/pressure-spans.ts";
import type { Line } from "../core/transcript.ts";
const BOTTOM_SLACK_PX = 40;
const atBottom = (el: HTMLElement): boolean => el.scrollHeight - el.clientHeight - el.scrollTop <= BOTTOM_SLACK_PX;
function LineText(props: Readonly<{ line: Line; underline: boolean }>) {
  const { t } = useI18n();
  const { line } = props;
  const span = props.underline ? pressureSpans({ id: line.id, t: line.t, text: line.text }, ENGINE_CONFIG)[0] : undefined;
  if (span === undefined) return <>{line.text}</>;
  return (
    <>
      {line.text.slice(0, span.start)}
      <mark className="bg-transparent font-semibold text-inherit underline decoration-2 underline-offset-4">{line.text.slice(span.start, span.end)}</mark>
      <span className="sr-only"> ({t("seance.transcript.pressure")})</span>
      {line.text.slice(span.end)}
    </>
  );
}
/** The redacted lines the room relayed, as text nodes. `underline` is the display-only stage-4 hint (D55). */
export function Transcript(props: Readonly<{ lines: readonly Line[]; underline: boolean }>) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  useLayoutEffect(() => {
    const el = box.current;
    if (el !== null && following) el.scrollTop = el.scrollHeight;
  }, [props.lines.length, following]);
  const jump = (): void => {
    const el = box.current;
    if (el !== null) el.scrollTop = el.scrollHeight;
    setFollowing(true);
  };
  return (
    <section className="flex flex-col gap-2">
      <h2 id="seance-transcript-title" className="font-heading text-xl font-semibold">{t("seance.transcript.heard")}</h2>
      <div
        ref={box} role="region" aria-labelledby="seance-transcript-title" tabIndex={0}
        onScroll={(event) => setFollowing(atBottom(event.currentTarget))}
        className="max-h-72 overflow-y-auto border-2 border-current/40 p-3 text-lg"
      >
        {props.lines.length === 0 ? <p className="opacity-80">{t("seance.transcript.empty")}</p> : (
          <ol className="flex flex-col gap-2">
            {props.lines.map((line) => (
              <li key={line.id}><LineText line={line} underline={props.underline} /></li>
            ))}
          </ol>
        )}
      </div>
      {following ? null : (
        <button type="button" onClick={jump} className="station-secondary self-start" style={{ minHeight: 56 }}>{t("seance.transcript.latest")}</button>
      )}
    </section>
  );
}
