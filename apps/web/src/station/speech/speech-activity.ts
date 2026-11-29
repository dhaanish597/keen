/** What the station's own speaker has done, shared with the recognition log. */
export interface SpeechActivity {
  readonly speaking: boolean;
  readonly lastEndAt: number | null;
  readonly lastText: string;
}

export const IDLE_SPEECH: SpeechActivity = { speaking: false, lastEndAt: null, lastText: "" };
