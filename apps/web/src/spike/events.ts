import { ECHO_SETTINGS } from "./config.ts";
import { classifyEcho, echoFlags } from "../station/speech/echo.ts";
import type { LogEntry } from "./log.ts";
import type { RecognizerEvent, RecognizerState } from "../station/speech/recognizer.ts";
import type { SpeechActivity } from "../station/speech/speech-activity.ts";

export type NewEntry = Omit<LogEntry, "id" | "elapsedMs">;

export interface RecognitionView {
  readonly state: RecognizerState;
  readonly interim: string;
  readonly restarts: number;
  readonly duplicates: number;
}

export const INITIAL_VIEW: RecognitionView = { state: "stopped", interim: "", restarts: 0, duplicates: 0 };

export function reduceView(view: RecognitionView, event: RecognizerEvent): RecognitionView {
  switch (event.type) {
    case "interim":
      return { ...view, interim: event.text };
    case "final":
      return { ...view, interim: "" };
    case "duplicate":
      return { ...view, duplicates: view.duplicates + 1 };
    case "restart":
      return { ...view, restarts: event.count };
    case "state":
      return { ...view, state: event.state, interim: event.state === "listening" ? view.interim : "" };
    case "error":
      return view;
  }
}

function finalEntry(event: Extract<RecognizerEvent, { type: "final" }>, speech: SpeechActivity): NewEntry {
  const verdict = classifyEcho({
    ...ECHO_SETTINGS,
    text: event.text,
    at: event.at,
    speaking: speech.speaking,
    lastEndAt: speech.lastEndAt,
    cutInText: speech.lastText,
  });
  return { kind: "final", text: event.text, confidence: event.confidence, flags: echoFlags(verdict) };
}

/** Maps a recognizer event to a log line, or null when it is not worth logging. */
export function eventToEntry(event: RecognizerEvent, speech: SpeechActivity): NewEntry | null {
  const info = (text: string): NewEntry => ({ kind: "info", text, confidence: null, flags: [] });
  switch (event.type) {
    case "interim":
      return null;
    case "final":
      return finalEntry(event, speech);
    case "duplicate":
      return info(`duplicate final dropped: ${event.text}`);
    case "restart":
      return info(`auto-restart #${event.count}`);
    case "state":
      return info(`recognition ${event.state}`);
    case "error": {
      const text = event.message ? `${event.code}: ${event.message}` : event.code;
      return { kind: "error", text, confidence: null, flags: [] };
    }
  }
}
