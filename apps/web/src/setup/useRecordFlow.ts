import { useEffect, useRef, useState } from "react";
import type { BrowserRecorderDeps } from "../private/browser.ts";
import { createRecorder, type Recorder, type RecorderError } from "../private/recorder.ts";
import { PrivateStoreError, type OpenedStore } from "../private/store.ts";

export type RecordFlowArgs = Readonly<{
  store: OpenedStore;
  recorderDeps: BrowserRecorderDeps | null;
  play: (clip: Blob) => Promise<void>;
  persist: () => Promise<boolean>;
}>;
export type Note = Readonly<{ key: string; kind: "alert" | "status" }>;
export type RecordFlow = Readonly<{
  phase: "idle" | "recording" | "saving";
  hasClip: boolean;
  playing: boolean;
  /** A reason recording is not possible at all, shown instead of the controls. */
  blockedKey: string | null;
  note: Note | null;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  play: () => Promise<void>;
  remove: () => Promise<void>;
}>;

const RECORDER_ERRORS: Readonly<Record<RecorderError, string>> = {
  unsupported: "setup.record.unsupported",
  denied: "setup.record.denied",
  failed: "setup.record.failed",
};

function storeErrorKey(error: unknown): string {
  if (!(error instanceof PrivateStoreError)) return "setup.record.failed";
  if (error.kind === "quota") return "setup.private.quota";
  return error.kind === "unavailable" ? "setup.private.cannot_keep" : "setup.record.failed";
}

type Outcome = Readonly<{ saved: boolean; note: Note }>;

/** Stops the recorder and keeps the clip in the private store. Reports what happened, never throws. */
async function saveRecording(recorder: Recorder, args: Pick<RecordFlowArgs, "store" | "persist">): Promise<Outcome> {
  const result = await recorder.stop();
  if (!result.ok) return { saved: false, note: { key: RECORDER_ERRORS[result.error], kind: "alert" } };
  try {
    await args.store.store.putVoice("family.keen", result.clip, { durationMs: result.durationMs });
    const kept = await args.persist();
    return { saved: true, note: { key: kept ? "setup.record.persisted" : "setup.record.not_persisted", kind: "status" } };
  } catch (error) {
    return { saved: false, note: { key: storeErrorKey(error), kind: "alert" } };
  }
}

type Clip = Readonly<{
  hasClip: boolean;
  playing: boolean;
  setHasClip: (value: boolean) => void;
  play: () => Promise<void>;
  remove: () => Promise<Note | null>;
}>;

/** The stored clip: whether there is one, playing it and deleting it. */
function useClip(args: RecordFlowArgs): Clip {
  const { store, play } = args;
  const [hasClip, setHasClip] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    // A failed read at the start only means there is no clip to show yet.
    void store.store.getVoice("family.keen").then((clip) => setHasClip(clip !== null), () => undefined);
  }, [store]);
  const playClip = async (): Promise<void> => {
    const clip = await store.store.getVoice("family.keen");
    if (clip === null || playing) return;
    setPlaying(true);
    await play(clip);
    setPlaying(false);
  };
  const remove = async (): Promise<Note | null> => {
    try {
      await store.store.deleteVoice("family.keen");
      setHasClip(false);
      return null;
    } catch (error) {
      return { key: storeErrorKey(error), kind: "alert" };
    }
  };
  return { hasClip, playing, setHasClip, play: playClip, remove };
}

/** Setup's record step as a small state machine over the recorder and the private store. */
export function useRecordFlow(args: RecordFlowArgs): RecordFlow {
  const { store, recorderDeps } = args;
  const [phase, setPhase] = useState<RecordFlow["phase"]>("idle");
  const [note, setNote] = useState<Note | null>(null);
  const clip = useClip(args);
  const recorder = useRef<Recorder | null>(null);
  const blockedKey = !store.available ? "setup.private.cannot_keep" : recorderDeps === null ? RECORDER_ERRORS.unsupported : null;
  useEffect(() => () => recorder.current?.cancel(), []);

  const stop = async (): Promise<void> => {
    if (recorder.current === null) return;
    setPhase("saving");
    const outcome = await saveRecording(recorder.current, args);
    if (outcome.saved) clip.setHasClip(true);
    setNote(outcome.note);
    setPhase("idle");
  };
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });

  const start = async (): Promise<void> => {
    if (recorderDeps === null) return;
    recorder.current = createRecorder({ ...recorderDeps, onAutoStop: () => void stopRef.current() });
    const started = await recorder.current.start();
    if (!started.ok) return setNote({ key: RECORDER_ERRORS[started.error], kind: "alert" });
    setNote(null);
    setPhase("recording");
  };
  const remove = async (): Promise<void> => setNote(await clip.remove());
  return { phase, hasClip: clip.hasClip, playing: clip.playing, blockedKey, note, start, stop, play: clip.play, remove };
}
