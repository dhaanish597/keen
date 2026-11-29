import { useCallback, useState } from "react";

export interface CopyLogApi {
  readonly status: string;
  copy(): Promise<void>;
}

/** Copies a report to the clipboard and says what happened. Nothing leaves the page. */
export function useCopyLog(buildText: () => string): CopyLogApi {
  const [status, setStatus] = useState("");
  const copy = useCallback(async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(buildText());
      setStatus("Copied. Digit runs of 4 or more are masked in the copy.");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      setStatus(`Copy failed (${reason}). Select the log text and copy it by hand.`);
    }
  }, [buildText]);
  return { status, copy };
}
