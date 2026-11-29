import { useCallback, useRef, useState } from "react";
import type { NewEntry } from "./events.ts";
import type { LogEntry } from "./log.ts";

export interface LogApi {
  readonly entries: readonly LogEntry[];
  add(entry: NewEntry): void;
  note(kind: "info" | "error", text: string): void;
  /** Restarts the mm:ss clock. Called on each Start. */
  resetClock(): void;
}

export function useLog(): LogApi {
  const [entries, setEntries] = useState<readonly LogEntry[]>([]);
  const nextId = useRef(1);
  const zero = useRef(Date.now());
  const add = useCallback((entry: NewEntry): void => {
    const full: LogEntry = { ...entry, id: nextId.current, elapsedMs: Date.now() - zero.current };
    nextId.current += 1;
    setEntries((previous) => [...previous, full]);
  }, []);
  const note = useCallback(
    (kind: "info" | "error", text: string): void => add({ kind, text, confidence: null, flags: [] }),
    [add],
  );
  const resetClock = useCallback((): void => {
    zero.current = Date.now();
  }, []);
  return { entries, add, note, resetClock };
}
