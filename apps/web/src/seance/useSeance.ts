// The React side of the séance: it creates one controller per call and reads its snapshot. All the
// deciding is in `seanceStep`; the sockets, stores and timers are in `SeanceController`.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { hangupAvailability, type HangupAvailability } from "./core/hangup-gate.ts";
import type { SeanceState } from "./core/seance-state.ts";
import { SeanceController, type SeanceOptions } from "./seance-controller.ts";
export type UseSeanceOptions = SeanceOptions;
export type UseSeance = Readonly<{
  state: SeanceState;
  /** The clock the page last read, so cooldowns and "last update" re-render. */
  now: number;
  availability: HangupAvailability;
  pressHangup: () => void;
  bannerRendered: (alertId: string) => void;
}>;
export function useSeance(options: UseSeanceOptions): UseSeance {
  // One controller per call; a new session id starts a new one.
  const controller = useMemo(() => new SeanceController(options), [options.sessionId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { controller.setOptions(options); });
  useEffect(() => {
    controller.start();
    return () => controller.stop();
  }, [controller]);
  const { state, clock } = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  return {
    state, now: clock, availability: hangupAvailability(state.hangup, clock, state.conn === "open"),
    pressHangup: controller.pressHangup, bannerRendered: controller.bannerRendered,
  };
}
