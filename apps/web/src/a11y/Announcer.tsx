import { useEffect, useRef, useSyncExternalStore } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { announcementsFor, type AnnounceState } from "./announce.ts";
const CLEAR_AFTER_MS = 1000;
// One region for the whole screen (R6.1). Screens call `useAnnounceState`; they never write to it.
let current: readonly string[] = [];
let clearTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const emit = (): void => { for (const listener of [...listeners]) listener(); };
function push(keys: readonly string[]): void {
  if (keys.length === 0) return;
  current = keys;
  emit();
  if (clearTimer !== null) clearTimeout(clearTimer);
  clearTimer = setTimeout(() => { current = []; clearTimer = null; emit(); }, CLEAR_AFTER_MS);
}
function reset(): void {
  if (clearTimer !== null) clearTimeout(clearTimer);
  clearTimer = null;
  current = [];
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
/** The screen's one polite live region: mounted at load, empty, cleared 1 s after each write. */
export function Announcer() {
  const { t } = useI18n();
  const keys = useSyncExternalStore(subscribe, () => current, () => []);
  useEffect(() => reset, []);
  return (
    <div data-announcer="" role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {keys.map((key) => t(key)).join(" ")}
    </div>
  );
}
/** Announces each change between renders once. The first render says nothing. */
export function useAnnounceState(state: AnnounceState): void {
  const previous = useRef<AnnounceState | null>(null);
  useEffect(() => {
    push(announcementsFor(previous.current, state));
    previous.current = state;
  }, [state]);
}
