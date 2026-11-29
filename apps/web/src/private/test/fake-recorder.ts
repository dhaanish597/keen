import { vi } from "vitest";
import type { MediaRecorderLike, RecorderDeps } from "../recorder.ts";

export type FakeRecorderEnv = Readonly<{
  deps: Omit<RecorderDeps, "onAutoStop">;
  track: { stop: ReturnType<typeof vi.fn> };
  recorder: FakeMediaRecorder;
}>;

export class FakeMediaRecorder implements MediaRecorderLike {
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  chunks: Blob[] = [new Blob(["family voice"], { type: "audio/webm" })];
  start = vi.fn(() => {
    this.state = "recording";
  });
  stop = vi.fn(() => {
    this.state = "inactive";
    for (const chunk of this.chunks) this.ondataavailable?.({ data: chunk });
    this.onstop?.();
  });
}

/** A recorder environment that needs no browser: one microphone track and one MediaRecorder. */
export function fakeRecorderEnv(over: Partial<Omit<RecorderDeps, "onAutoStop">> = {}): FakeRecorderEnv {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const recorder = new FakeMediaRecorder();
  return {
    track,
    recorder,
    deps: {
      isTypeSupported: () => true,
      getUserMedia: vi.fn(async () => stream),
      createMediaRecorder: vi.fn(() => recorder),
      now: () => Date.now(),
      ...over,
    },
  };
}
