import { LANGS, isLangCode, type LangCode } from "./config.ts";
import type { RecognitionView } from "./events.ts";
import { FIELD, PRIMARY_BUTTON, Panel, Row, SECONDARY_BUTTON } from "./ui.tsx";

const STATE_TEXT = {
  stopped: "Stopped",
  listening: "Listening",
  paused: "Paused while the station speaks",
} as const;

export interface ListenPanelProps {
  readonly lang: LangCode;
  readonly onLang: (lang: LangCode) => void;
  readonly view: RecognitionView;
  readonly supported: boolean;
  readonly onStart: () => void;
  readonly onStop: () => void;
}

function LangSelect(props: Pick<ListenPanelProps, "lang" | "onLang"> & { disabled: boolean }) {
  return (
    <label className="flex flex-col gap-1 text-base text-cloak">
      Language
      <select
        className={FIELD}
        value={props.lang}
        disabled={props.disabled}
        onChange={(event) => isLangCode(event.target.value) && props.onLang(event.target.value)}
      >
        {LANGS.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ListenPanel(props: ListenPanelProps) {
  const { view } = props;
  const active = view.state !== "stopped";
  return (
    <Panel title="Listen">
      <LangSelect lang={props.lang} onLang={props.onLang} disabled={active} />
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={PRIMARY_BUTTON} disabled={active || !props.supported} onClick={props.onStart}>
          Start listening
        </button>
        <button type="button" className={SECONDARY_BUTTON} disabled={!active} onClick={props.onStop}>
          Stop listening
        </button>
      </div>
      <p role="status" className="text-lg font-semibold">
        {props.supported ? STATE_TEXT[view.state] : "Speech recognition is not supported in this browser"}
      </p>
      <p className="min-h-14 rounded-lg bg-bakelite p-3 text-lg text-cloak" aria-label="Current interim line">
        {view.interim || "(interim text appears here)"}
      </p>
      <Row label="Auto-restarts" value={String(view.restarts)} />
      <Row label="Repeated finals dropped" value={String(view.duplicates)} />
    </Panel>
  );
}
