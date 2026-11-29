// The offer to bury a script (replay-graveyard 7.1, 7.3, 7.4). It starts from the call summary the
// station built from engine state when the call ended: keys and numbers, no text. The summary lives in
// memory for at most 10 minutes. What the user previews is the exact body that is sent.
import { toTombstone, type FamilyGuess, type TombstoneSubmit } from "@keen/engine";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { CallEnd } from "../station/runtime.ts";
import { submitTombstone } from "./client.ts";
import { indiaDay } from "./day.ts";

export const BURY_WINDOW_MS = 10 * 60_000;
export type BuryStatus = "idle" | "sending" | "sent" | "failed";

type Mine = Readonly<{ end: CallEnd | null; family: FamilyGuess | null; status: BuryStatus; closed: boolean }>;
const fresh = (end: CallEnd | null): Mine => ({ end, family: null, status: "idle", closed: false });

export type UseBury = Readonly<{
  /** The card to preview, or null when nothing is offered. */
  tombstone: TombstoneSubmit | null;
  setFamily: (family: FamilyGuess) => void;
  status: BuryStatus;
  send: () => Promise<void>;
  dismiss: () => void;
}>;

export type UseBuryInput = Readonly<{
  callEnd: CallEnd | null;
  source: "live" | "replay";
  fetchFn: typeof fetch;
  now: () => number;
}>;

export function useBury({ callEnd, source, fetchFn, now }: UseBuryInput): UseBury {
  const [stored, setStored] = useState<Mine>(() => fresh(callEnd));
  const mine = stored.end === callEnd ? stored : fresh(callEnd);
  const update = useCallback((changes: Partial<Mine>): void => setStored({ ...mine, ...changes }), [mine]);
  useEffect(() => {
    if (callEnd === null) return;
    const timer = setTimeout(() => setStored({ ...fresh(callEnd), closed: true }), BURY_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [callEnd]);
  const tombstone = useMemo(() => {
    if (callEnd === null || callEnd.summary === null || callEnd.token === null || mine.closed) return null;
    const summary = { ...callEnd.summary, family: mine.family ?? callEnd.summary.family };
    return toTombstone(summary, { lang: callEnd.lang, day: indiaDay(now()), source });
    // `now` is read once per offer: the card must not change under the user's eyes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callEnd, mine.family, mine.closed, source]);
  const send = useCallback(async (): Promise<void> => {
    if (tombstone === null || callEnd?.token == null || mine.status === "sending" || mine.status === "sent") return;
    setStored({ ...mine, status: "sending" });
    const result = await submitTombstone(fetchFn, callEnd.token, tombstone);
    setStored((latest) => (latest.end === callEnd ? { ...latest, status: result.ok ? "sent" : "failed" } : latest));
  }, [tombstone, callEnd, mine, fetchFn]);
  return {
    tombstone, status: mine.status, send,
    setFamily: (family) => update({ family }),
    dismiss: () => update({ closed: true }),
  };
}
