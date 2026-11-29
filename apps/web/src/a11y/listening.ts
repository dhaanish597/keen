import { useEffect, useSyncExternalStore } from "react";
// Whether the station is listening, so the language switch can lock itself (R8.4, D33): recognition
// uses the screen language, so changing it mid-call would change what Keen hears.
let listening = false;
const listeners = new Set<() => void>();
export function setListening(value: boolean): void {
  if (listening === value) return;
  listening = value;
  for (const listener of [...listeners]) listener();
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function useListening(): boolean {
  return useSyncExternalStore(subscribe, () => listening, () => false);
}
/** The station calls this with its own state; it resets when the station unmounts. */
export function useReportListening(value: boolean): void {
  useEffect(() => {
    setListening(value);
    return () => setListening(false);
  }, [value]);
}
