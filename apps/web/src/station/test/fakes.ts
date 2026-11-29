// Fakes for the runtime and its privacy property: a room that records what is sent, effects that
// record what is spoken, and a storage that records what is written.
import type { ClientMessage } from "@keen/engine/switchboard";
import type { ClientEvent } from "../../switchboard/client.ts";
import type { SpeechJob } from "../core/station-step.ts";
import type { RoomConnection, RoomOpened } from "../room.ts";
import type { StationEffects } from "../runtime.ts";
export type FakeRoom = RoomConnection & Readonly<{
  sent: ClientMessage[]; acks: string[]; emit: (event: ClientEvent) => void; closed: () => boolean; opens: () => number;
  setReachable: (value: boolean) => void;
}>;
export function fakeRoom(opened: RoomOpened | null = { sessionId: "abcdefghijklmnop", token: "tok-1", telegramGuardians: 0 }): FakeRoom {
  const listeners = new Set<(event: ClientEvent) => void>();
  const sent: ClientMessage[] = [];
  const acks: string[] = [];
  let open = false;
  let reachable = false;
  let opens = 0;
  return {
    sent, acks,
    async open() { opens += 1; open = opened !== null; return opened; },
    opens: () => opens,
    close() { open = false; },
    send(message) { if (open) sent.push(message); return open; },
    ack(ref) { acks.push(ref); return open; },
    subscribe(listener) { listeners.add(listener); return () => void listeners.delete(listener); },
    anyReachable: () => reachable,
    notified: () => false,
    token: () => (open ? opened?.token ?? null : null),
    emit: (event) => listeners.forEach((listener) => listener(event)),
    closed: () => !open,
    setReachable: (value) => void (reachable = value),
  };
}
export type FakeEffects = StationEffects & Readonly<{ spoken: SpeechJob[]; calls: string[]; finish: () => void }>;
export function fakeEffects(): FakeEffects {
  const spoken: SpeechJob[] = [];
  const calls: string[] = [];
  const waiting: (() => void)[] = [];
  return {
    spoken, calls,
    speak: (job) => (spoken.push(job), new Promise<void>((resolve) => waiting.push(resolve))),
    pauseRecognition: () => void calls.push("pause"),
    resumeRecognition: () => void calls.push("resume"),
    finish: () => waiting.splice(0).forEach((resolve) => resolve()),
  };
}
export function memoryStorage(): Storage & { writes: string[] } {
  const data = new Map<string, string>();
  const writes: string[] = [];
  return {
    writes,
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void (writes.push(`${k}=${v}`), data.set(k, v)),
  };
}
