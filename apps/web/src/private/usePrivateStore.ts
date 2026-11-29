import { useEffect, useState } from "react";
import { openPrivateStoreSafe, type OpenedStore } from "./store.ts";

/** Opens the station's private IndexedDB store once. Null while it opens. */
export function usePrivateStore(provided?: OpenedStore): OpenedStore | null {
  const [opened, setOpened] = useState<OpenedStore | null>(provided ?? null);
  useEffect(() => {
    if (provided) return;
    let cancelled = false;
    void openPrivateStoreSafe(window.indexedDB).then((result) => {
      if (!cancelled) setOpened(result);
    });
    return () => {
      cancelled = true;
    };
  }, [provided]);
  return provided ?? opened;
}
