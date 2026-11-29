import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { holdProgress, holdStep, type HoldEvent, type HoldState } from "./hold.ts";

const IDLE: HoldState = { pressedAt: null, done: false };
const TICK_MS = 50;
const isActivationKey = (key: string): boolean => key === "Enter" || key === " ";

export type HoldHandlers = Readonly<{
  onPointerDown: (event: PointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
  onBlur: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
  onKeyUp: (event: KeyboardEvent) => void;
  onContextMenu: (event: { preventDefault(): void }) => void;
}>;
export type UseHold = Readonly<{ progress: number; holding: boolean; handlers: HoldHandlers }>;

function holdHandlers(send: (kind: HoldEvent["kind"]) => void): HoldHandlers {
  return {
    onPointerDown: (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      send("down");
    },
    onPointerUp: () => send("up"),
    onPointerCancel: () => send("cancel"),
    onPointerLeave: () => send("cancel"),
    onBlur: () => send("cancel"),
    onKeyDown: (event) => {
      if (!isActivationKey(event.key)) return;
      event.preventDefault();
      if (!event.repeat) send("down");
    },
    onKeyUp: (event) => {
      if (isActivationKey(event.key)) send("up");
    },
    onContextMenu: (event) => event.preventDefault(),
  };
}

/** Drives `holdStep` from pointer, touch and keyboard input. `onComplete` runs once. */
export function useHold(onComplete: () => void): UseHold {
  const [state, setState] = useState<HoldState>(IDLE);
  const [now, setNow] = useState(0);
  const stateRef = useRef<HoldState>(IDLE);
  const completeRef = useRef(onComplete);
  useEffect(() => {
    completeRef.current = onComplete;
  }, [onComplete]);

  const send = useCallback((kind: HoldEvent["kind"]): void => {
    const at = Date.now();
    const before = stateRef.current;
    const after = holdStep(before, { kind, at });
    setNow(at);
    if (after === before) return;
    stateRef.current = after;
    setState(after);
    if (!before.done && after.done) completeRef.current();
  }, []);

  useEffect(() => {
    if (state.pressedAt === null) return;
    const id = setInterval(() => send("tick"), TICK_MS);
    const onHidden = (): void => {
      if (document.visibilityState === "hidden") send("cancel");
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [state.pressedAt, send]);

  const handlers = holdHandlers(send);
  return { progress: holdProgress(state, now), holding: state.pressedAt !== null, handlers };
}
