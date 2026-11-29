export interface SpeakOptions {
  /** Called exactly once. `null` means the utterance ended normally. */
  readonly onDone: (problem: string | null) => void;
  readonly fallbackMs: number;
}

/**
 * Speaks one utterance and reports completion exactly once, through onend, onerror
 * or a fallback timer, because Chrome does not always fire onend.
 */
export function speakOnce(
  synth: SpeechSynthesis,
  utterance: SpeechSynthesisUtterance,
  options: SpeakOptions,
): void {
  let finished = false;
  const finish = (problem: string | null): void => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    options.onDone(problem);
  };
  const timer = setTimeout(() => finish("no end event from speechSynthesis"), options.fallbackMs);
  utterance.onend = () => finish(null);
  utterance.onerror = (event) => finish(event.error);
  if (synth.speaking) synth.cancel();
  synth.speak(utterance);
}
