import { CUT_IN_TEXT, type LangCode } from "./config.ts";
import { PRIMARY_BUTTON, Panel, Row, SECONDARY_BUTTON } from "./ui.tsx";

export interface CutInPanelProps {
  readonly lang: LangCode;
  readonly pauseWhileSpeaking: boolean;
  readonly onPause: (value: boolean) => void;
  readonly speaking: boolean;
  readonly voiceUsed: string | null;
  readonly voiceNames: readonly string[];
  readonly onSpeak: () => void;
  readonly onTone: () => void;
}

function PauseSwitch(props: Pick<CutInPanelProps, "pauseWhileSpeaking" | "onPause">) {
  return (
    <label className="flex min-h-14 items-center gap-3 text-lg">
      <input
        type="checkbox"
        role="switch"
        className="size-7 accent-lamp"
        checked={props.pauseWhileSpeaking}
        onChange={(event) => props.onPause(event.target.checked)}
      />
      Pause recognition while speaking
    </label>
  );
}

function VoiceList(props: Pick<CutInPanelProps, "lang" | "voiceNames">) {
  return (
    <details className="text-base">
      <summary className="min-h-14 py-3">
        Voices for {props.lang} ({props.voiceNames.length})
      </summary>
      <ul className="list-disc pl-6">
        {props.voiceNames.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
    </details>
  );
}

export function CutInPanel(props: CutInPanelProps) {
  return (
    <Panel title="Cut-in and tone">
      <p className="text-base text-cloak">{CUT_IN_TEXT[props.lang]}</p>
      <PauseSwitch pauseWhileSpeaking={props.pauseWhileSpeaking} onPause={props.onPause} />
      <button type="button" className={PRIMARY_BUTTON} disabled={props.speaking} onClick={props.onSpeak}>
        Speak cut-in
      </button>
      <button type="button" className={SECONDARY_BUTTON} onClick={props.onTone}>
        Play intrusion tone
      </button>
      <Row label="Voice used" value={props.voiceUsed ?? "(none yet)"} />
      <VoiceList lang={props.lang} voiceNames={props.voiceNames} />
    </Panel>
  );
}
