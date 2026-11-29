import { useEffect, useState } from "react";
import { useReportListening } from "../a11y/listening.ts";
import { SetupFlow } from "../setup/SetupFlow.tsx";
import { isSetupDone, markSetupDone } from "../setup/setup-done.ts";
import { StationScreen } from "./ui/StationScreen.tsx";
import { useStationRuntime, type UseStationRuntimeOptions } from "./useStationRuntime.ts";
function StationHome({ options }: Readonly<{ options?: UseStationRuntimeOptions }>) {
  const station = useStationRuntime(options);
  useReportListening(station.listening.phase === "listening");
  return (
    <StationScreen
      listening={station.listening}
      view={station.view}
      hasSecret={station.hasSecret}
      onStart={() => void station.start()}
      onStop={() => void station.stop()}
      onDismissHangup={station.dismissHangup}
      onCloseKeen={station.closeKeen}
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
