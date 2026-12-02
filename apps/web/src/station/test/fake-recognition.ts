/** A stand-in for the browser's SpeechRecognition: tests push results, errors and end events by hand. */
export class FakeRecognition extends EventTarget {
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: ((ev: Event) => void) | null = null;
  onend: ((ev: Event) => void) | null = null;
  onerror: ((ev: SpeechRecognitionErrorEvent) => void) | null = null;
  onresult: ((ev: SpeechRecognitionEvent) => void) | null = null;
  starts = 0;
  aborts = 0;
  stops = 0;
  running = false;
  start(): void {
    if (this.running) throw new Error("InvalidStateError");
    this.running = true;
    this.starts += 1;
  }
  stop(): void {
    this.stops += 1;
  }
  abort(): void {
    this.aborts += 1;
  }
  endNow(): void {
    this.running = false;
    this.onend?.(new Event("end"));
  }
  say(parts: readonly { text: string; final: boolean; confidence?: number }[], resultIndex = 0): void {
    const results = parts.map((p) => Object.assign([{ transcript: p.text, confidence: p.confidence ?? 0.9 }], { isFinal: p.final }));
    this.onresult?.({ resultIndex, results } as unknown as SpeechRecognitionEvent);
  }
  fail(error: string): void {
    this.onerror?.({ error, message: "" } as unknown as SpeechRecognitionErrorEvent);
  }
}
