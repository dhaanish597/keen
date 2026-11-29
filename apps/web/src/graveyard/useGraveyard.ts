// Loads the public graveyard one page at a time (replay-graveyard 10.1, 10.3). A failed first page is
// an error with a retry; a failed later page keeps the cards already shown. Never throws.
import type { Tombstone } from "@keen/engine";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { fetchGraveyard } from "./client.ts";

export type GraveyardState = Readonly<{
  status: "loading" | "ready" | "error";
  tombstones: readonly Tombstone[];
  nextCursor: string | null;
  loadingMore: boolean;
  moreFailed: boolean;
}>;
type Action =
  | Readonly<{ kind: "restart" }>
  | Readonly<{ kind: "first_loaded"; tombstones: readonly Tombstone[]; nextCursor: string | null }>
  | Readonly<{ kind: "first_failed" }>
  | Readonly<{ kind: "more_started" }>
  | Readonly<{ kind: "more_loaded"; tombstones: readonly Tombstone[]; nextCursor: string | null }>
  | Readonly<{ kind: "more_failed" }>;
const INITIAL: GraveyardState = { status: "loading", tombstones: [], nextCursor: null, loadingMore: false, moreFailed: false };

/** Appends `next` to `have`, dropping any id already shown (a cursor page can overlap after a change). */
function append(have: readonly Tombstone[], next: readonly Tombstone[]): readonly Tombstone[] {
  const seen = new Set(have.map((t) => t.id));
  return [...have, ...next.filter((t) => !seen.has(t.id))];
}
export function graveyardReducer(state: GraveyardState, action: Action): GraveyardState {
  switch (action.kind) {
    case "restart": return INITIAL;
    case "first_loaded": return { ...INITIAL, status: "ready", tombstones: action.tombstones, nextCursor: action.nextCursor };
    case "first_failed": return { ...INITIAL, status: "error" };
    case "more_started": return { ...state, loadingMore: true, moreFailed: false };
    case "more_loaded":
      return { ...state, loadingMore: false, tombstones: append(state.tombstones, action.tombstones), nextCursor: action.nextCursor };
    case "more_failed": return { ...state, loadingMore: false, moreFailed: true };
  }
}
export type GraveyardApi = Readonly<{ state: GraveyardState; loadMore: () => void; retry: () => void }>;

export function useGraveyard(fetchFn: typeof fetch): GraveyardApi {
  const [state, dispatch] = useReducer(graveyardReducer, INITIAL);
  const [attempt, nextAttempt] = useReducer((n: number) => n + 1, 0);
  const inFlight = useRef(false);
  const cursor = useRef<string | null>(null);
  cursor.current = state.nextCursor;

  useEffect(() => {
    let cancelled = false;
    inFlight.current = false;
    void fetchGraveyard(fetchFn, null).then((result) => {
      if (cancelled) return;
      dispatch(result.ok ? { kind: "first_loaded", tombstones: result.page.tombstones, nextCursor: result.page.nextCursor } : { kind: "first_failed" });
    });
    return () => {
      cancelled = true;
    };
  }, [fetchFn, attempt]);

  const loadMore = useCallback(() => {
    const at = cursor.current;
    if (at === null || inFlight.current) return;
    inFlight.current = true;
    dispatch({ kind: "more_started" });
    void fetchGraveyard(fetchFn, at).then((result) => {
      inFlight.current = false;
      dispatch(result.ok ? { kind: "more_loaded", tombstones: result.page.tombstones, nextCursor: result.page.nextCursor } : { kind: "more_failed" });
    });
  }, [fetchFn]);

  const retry = useCallback(() => {
    if (state.status === "error") {
      dispatch({ kind: "restart" });
      nextAttempt();
    } else loadMore();
  }, [state.status, loadMore]);
  return { state, loadMore, retry };
}
