import { useCallback, useEffect, useState } from "react";
import type { StationViewState } from "../station-controller.ts";
import type { StationView } from "../runtime.ts";
import { foldReport, snapshotOf, type CallReport } from "./call-report.ts";
export type UseCallReport = Readonly<{ report: CallReport | null; dismiss: () => void }>;
/** Follows the station's stage numbers and flags (never its text) and keeps the report of the last call. */
export function useCallReport(listening: StationViewState, view: StationView, now: () => number = Date.now): UseCallReport {
  const [report, setReport] = useState<CallReport | null>(null);
  const { phase } = listening;
  const { station } = view;
  useEffect(() => {
    setReport((prev) => foldReport(prev, snapshotOf(phase, station, now())));
  }, [phase, station, now]);
  const dismiss = useCallback(() => setReport(null), []);
  return { report, dismiss };
}
