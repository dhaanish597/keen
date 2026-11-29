import { useEffect, useState } from "react";
import { useReportListening } from "../a11y/listening.ts";
import { BuryOffer } from "../graveyard/ui/BuryOffer.tsx";
import { SetupFlow } from "../setup/SetupFlow.tsx";
import { isSetupDone, markSetupDone } from "../setup/setup-done.ts";
import type { CallEnd } from "./runtime.ts";
import { keenCardOpen } from "../keen/keen-flags.ts";
import { TollTicketCard } from "./ticket/TollTicketCard.tsx";
import { useCallReport } from "./ticket/useCallReport.ts";
import { StationFrame } from "./ui/StationFrame.tsx";
import { StationScreen } from "./ui/StationScreen.tsx";
import { useStationRuntime, type UseStationRuntimeOptions } from "./useStationRuntime.ts";
function StationHome({ options }: Readonly<{ options?: UseStationRuntimeOptions }>) {
  // The summary of the call that just ended (keys only), for the offer to bury it. A new call drops it.
  const [callEnd, setCallEnd] = useState<CallEnd | null>(null);
  const station = useStationRuntime({ ...options, beforeClear: setCallEnd });
  useReportListening(station.listening.phase === "listening");
  const { report, dismiss } = useCallReport(station.listening, station.view);
  const { listening, view } = station;
  // The toll ticket takes the screen once the call is over and no card or prompt is still open.
  const ticket = report !== null && report.endedAt !== null && listening.phase === "idle" && !listening.stoppedOpen && !keenCardOpen(view.station.keen) && !view.station.hangupPrompt;
  const bury = <BuryOffer callEnd={callEnd} source="live" {...(options?.fetchFn ? { fetchFn: options.fetchFn } : {})} />;
  if (ticket) {
    return (
      <StationFrame>
        <TollTicketCard report={report} onDone={dismiss} />
        {bury}
      </StationFrame>
    );
  }
  return (
    <StationScreen
      listening={station.listening}
      view={station.view}
      hasSecret={station.hasSecret}
      onStart={() => {
        setCallEnd(null);
        void station.start();
      }}
      onStop={() => void station.stop()}
      onDismissHangup={station.dismissHangup}
      onCloseKeen={station.closeKeen}
      extra={bury}
    />
  );
}
/** `/`: setup first on a new device (after consent), then the station itself. */
export function StationRoute(props: Readonly<{ storage?: Storage; options?: UseStationRuntimeOptions }>) {
  const storage = props.storage ?? window.localStorage;
  const [ready, setReady] = useState(() => isSetupDone(storage));
  useEffect(() => {
    document.title = "Keen";
  }, []);
  if (!ready) {
    return (
      <SetupFlow
        storage={storage}
        onFinish={() => {
          markSetupDone(storage);
          setReady(true);
        }}
      />
    );
  }
  return <StationHome {...(props.options ? { options: props.options } : {})} />;
}
