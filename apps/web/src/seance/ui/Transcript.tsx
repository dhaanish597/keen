import { ENGINE_CONFIG } from "@keen/engine";
import { useLayoutEffect, useRef, useState } from "react";
import { Speaker } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { lineParts } from "../core/line-parts.ts";
import { lineTime } from "../core/line-time.ts";
import { pressureSpans } from "../core/pressure-spans.ts";
import type { Line } from "../core/transcript.ts";
import "../seance.css";
const BOTTOM_SLACK_PX = 40;
const atBottom = (el: HTMLElement): boolean => el.scrollHeight - el.clientHeight - el.scrollTop <= BOTTOM_SLACK_PX;
/** A redaction token as a solid ink bar. The words that stand for it are for assistive technology only. */
function Bar(props: Readonly<{ token: string }>) {
  const { t } = useI18n();
  return (
    <span data-token={props.token} className="seance-redaction">
      <span className="sr-only">{t("seance.transcript.hidden")}</span>
    </span>
  );
}
function LineText(props: Readonly<{ line: Line; underline: boolean }>) {
  const { t } = useI18n();
  const { line } = props;
  const span = props.underline ? pressureSpans({ id: line.id, t: line.t, text: line.text }, ENGINE_CONFIG)[0] : undefined;
  const parts = lineParts(line.text, span);
  if (span === undefined && parts.length <= 1 && !parts.some((p) => p.token)) return <>{line.text}</>;
  return (
    <>
      {parts.map((part, i) => {
        if (part.token) return <Bar key={i} token={part.text} />;
        if (!part.pressure) return <span key={i}>{part.text}</span>;
        return (
          <span key={i}>
            <mark className="seance-pressure bg-transparent font-semibold text-inherit underline decoration-rust decoration-[3px] underline-offset-4">{part.text}</mark>
            <span className="sr-only"> ({t("seance.transcript.pressure")})</span>
          </span>
        );
      })}
    </>
  );
}
/** The redacted lines the room relayed, as a telegram tape: one ruled row per line with its time. `underline` is the display-only stage-4 hint (D55). */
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
    <section className="flex flex-col gap-3">
      <h2 id="seance-transcript-title" className="flex items-center gap-3"><Speaker size={36} className="shrink-0 text-exchange" />{t("seance.transcript.heard")}</h2>
      <div
        ref={box} role="region" aria-labelledby="seance-transcript-title" tabIndex={0}
        onScroll={(event) => setFollowing(atBottom(event.currentTarget))}
        className="seance-tape max-h-80 overflow-y-auto"
      >
        {props.lines.length === 0 ? <p className="px-4 py-3 text-muted">{t("seance.transcript.empty")}</p> : (
          <ol>
            {props.lines.map((line) => (
              <li key={line.id} className="seance-tape-row">
                <span aria-hidden="true" className="seance-mono pt-[0.2em] text-muted">{lineTime(line.t)}</span>
                <span data-line-text="" className="min-w-0">
                  <LineText line={line} underline={props.underline} />
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {following ? null : (
        <button type="button" onClick={jump} className="plate self-start font-bold" style={{ minHeight: 56 }}>{t("seance.transcript.latest")}</button>
      )}
    </section>
  );
}
