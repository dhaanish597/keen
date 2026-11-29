import { checklistLines, type Checklist } from "./checklist.ts";
import type { RecognitionView } from "./events.ts";
import type { WakeLockStatus } from "./useWakeLock.ts";

export interface SettingsInput {
  readonly lang: string;
  readonly pauseWhileSpeaking: boolean;
  readonly voiceUsed: string | null;
  readonly view: RecognitionView;
  readonly wakeLock: WakeLockStatus;
  readonly secureContext: boolean;
  readonly recognitionSupported: boolean;
  readonly checklist: Checklist;
}

export function settingsLines(input: SettingsInput): readonly string[] {
  return [
    `Language: ${input.lang}`,
    `Pause recognition while speaking: ${input.pauseWhileSpeaking ? "ON" : "OFF"}`,
    `Voice used for cut-in: ${input.voiceUsed ?? "(not used)"}`,
    `Auto-restarts: ${input.view.restarts}`,
    `Repeated finals dropped: ${input.view.duplicates}`,
    `Speech recognition supported: ${input.recognitionSupported ? "yes" : "no"}`,
    `Secure context (HTTPS): ${input.secureContext ? "yes" : "no"}`,
    `Wake lock: ${input.wakeLock}`,
    "Checklist:",
    ...checklistLines(input.checklist),
  ];
}
