// Runs `seanceKeenStep` against Web Audio. The AudioContext may only be created in a tap, so the
// hook listens for the first tap on the page; the keen then plays at once if it is already due, or
// on the next tap while the card is still open (the-keen R7.5).
import { useCallback, useEffect, useRef, useState } from "react";
import { audioHub, type AudioHubStore } from "../audio/context.ts";
import { scheduleSound, type StopSound } from "../audio/schedule.ts";
import type { SoundSetting } from "../audio/sounds.ts";
import { initialKeenState, seanceKeenStep, type SeanceKeenEvent, type SeanceKeenState } from "./seance-keen.ts";
const LEAD_S = 0.05;
export type UseSeanceKeenOptions = Readonly<{
  sessionId: string;
  sound: SoundSetting;
  hub?: AudioHubStore;
  schedule?: typeof scheduleSound;
}>;
export type UseSeanceKeen = Readonly<{ state: SeanceKeenState; trigger: () => void; close: () => void }>;
export function useSeanceKeen(options: UseSeanceKeenOptions): UseSeanceKeen {
  const { sessionId } = options;
  const [state, setState] = useState(() => initialKeenState(sessionId));
  const stateRef = useRef(state);
  const stopRef = useRef<StopSound | null>(null);
  const optsRef = useRef(options);
  useEffect(() => { optsRef.current = options; });
  const apply = useCallback((event: SeanceKeenEvent): void => {
    const o = optsRef.current;
    const out = seanceKeenStep(stateRef.current, event, o.sound);
    stateRef.current = out.state;
    setState(out.state);
    if (event.kind === "closed") { stopRef.current?.(); stopRef.current = null; }
    const hub = (o.hub ?? audioHub()).get();
    if (out.play !== null && hub !== null) {
      stopRef.current = (o.schedule ?? scheduleSound)(hub.ctx, hub.out, out.play, hub.ctx.currentTime + LEAD_S);
    }
  }, []);
  useEffect(() => {
    const onTap = (): void => {
      const o = optsRef.current;
      if (o.sound === "off" || stateRef.current.audioUnlocked) return;
      void (o.hub ?? audioHub()).unlock().then((hub) => { if (hub !== null) apply({ kind: "audio_unlocked" }); });
    };
    window.addEventListener("pointerdown", onTap, true);
    window.addEventListener("keydown", onTap, true);
    return () => {
      window.removeEventListener("pointerdown", onTap, true);
      window.removeEventListener("keydown", onTap, true);
      stopRef.current?.();
    };
  }, [apply]);
  return {
    state,
    trigger: useCallback(() => apply({ kind: "trigger" }), [apply]),
    close: useCallback(() => apply({ kind: "closed" }), [apply]),
  };
}
