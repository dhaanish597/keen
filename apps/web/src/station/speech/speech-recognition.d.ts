// lib.dom ships the Web Speech result and event types but not the recognition
// constructor, which Chrome exposes as webkitSpeechRecognition. Minimal typing
// for the spike only. Names are prefixed so they cannot clash with a future lib.dom.
interface KeenRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((ev: Event) => void) | null;
  onend: ((ev: Event) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEvent) => void) | null;
  onresult: ((ev: SpeechRecognitionEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface KeenRecognitionConstructor {
  new (): KeenRecognition;
}

interface Window {
  SpeechRecognition?: KeenRecognitionConstructor;
  webkitSpeechRecognition?: KeenRecognitionConstructor;
}
