import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import type { TFunction } from "../i18n/t.ts";
import { announcementsFor, type AnnounceState } from "./announce.ts";
const CLEAR_AFTER_MS = 1000;
// One region for the whole screen (R6.1). Screens call `useAnnounceState`; they never write to it.
/**
 * One thing to say. `id` names the state (equal ids are the same state, whatever the language); `say`
 * builds the text from the visible text's keys when the region is drawn, so the language is the current one.
 * A `quiet` message updates what the screen has "already said" without being spoken (a dialog is open).
 */
export type Message = Readonly<{ id: string; say: (t: TFunction) => string; quiet?: boolean }>;
let current: readonly Message[] = [];
let clearTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const emit = (): void => { for (const listener of [...listeners]) listener(); };
function push(messages: readonly Message[]): void {
  if (messages.length === 0) return;
  current = messages;
  emit();
  if (clearTimer !== null) clearTimeout(clearTimer);
  clearTimer = setTimeout(() => { current = []; clearTimer = null; emit(); }, CLEAR_AFTER_MS);
}
function reset(): void {
  if (clearTimer !== null) clearTimeout(clearTimer);
  clearTimer = null;
  const had = current.length > 0;
  current = [];
  if (had) emit(); // an Announcer that rendered the stale text redraws empty
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
/** The screen's one polite live region: mounted at load, empty, cleared 1 s after each write. */
export function Announcer() {
  const { t } = useI18n();
  const messages = useSyncExternalStore(subscribe, () => current, () => []);
  // Reset on mount as well as on unmount: a screen that pushed while no Announcer was mounted (a
  // test, or a route change) must not leave its message for the next one. Layout effects run before
  // the passive effects where screens push, so a push in the same commit is kept.
  useLayoutEffect(() => { reset(); return reset; }, []);
  return (
    <div data-announcer="" role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {messages.map((message) => message.say(t)).join(" ")}
    </div>
  );
}
/** Announces each change between renders once. The first render says nothing. */
export function useAnnounceState(state: AnnounceState): void {
  const previous = useRef<AnnounceState | null>(null);
  useEffect(() => {
    push(announcementsFor(previous.current, state).map((key) => ({ id: key, say: (t: TFunction) => t(key) })));
    previous.current = state;
  }, [state]);
}

/**
 * For screens whose text needs parameters (a stage number, a nickname). One call per screen: its
 * slots are compared with the last render's, in order, and the changed ones are written together.
 * A slot that is null says nothing; the first render says nothing.
 */
export function useAnnounceMessages(messages: readonly (Message | null)[]): void {
  const previous = useRef<readonly (string | null)[] | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = messages.map((message) => message?.id ?? null);
    if (before === null) return;
    push(messages.flatMap((message, slot) => (message !== null && message.quiet !== true && message.id !== before[slot] ? [message] : [])));
  });
}
