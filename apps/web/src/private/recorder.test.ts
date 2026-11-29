import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CLIP_MS, createRecorder, pickMimeType, type MediaRecorderLike, type RecorderDeps } from "./recorder.ts";

describe("pickMimeType", () => {
  it("prefers webm opus, then mp4, then ogg opus", () => {
    const all = new Set(["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]);
    expect(pickMimeType((t) => all.has(t))).toBe("audio/webm;codecs=opus");
    expect(pickMimeType((t) => t !== "audio/webm;codecs=opus" && all.has(t))).toBe("audio/mp4");
    expect(pickMimeType((t) => t === "audio/ogg;codecs=opus")).toBe("audio/ogg;codecs=opus");
  });
  it("returns null when nothing is supported", () => {
    expect(pickMimeType(() => false)).toBeNull();
  });
});

class FakeMediaRecorder implements MediaRecorderLike {
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  chunks: Blob[] = [new Blob(["part one "], { type: "audio/webm" }), new Blob(["part two"], { type: "audio/webm" })];
  start = vi.fn(() => {
    this.state = "recording";
  });
  stop = vi.fn(() => {
    this.state = "inactive";
    for (const chunk of this.chunks) this.ondataavailable?.({ data: chunk });
    this.onstop?.();
  });
}

function setup(over: Partial<RecorderDeps> = {}) {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track, track] } as unknown as MediaStream;
  const recorder = new FakeMediaRecorder();
  const deps: RecorderDeps = {
    isTypeSupported: () => true,
    getUserMedia: vi.fn(async () => stream),
    createMediaRecorder: vi.fn(() => recorder),
    now: () => Date.now(),
    onAutoStop: vi.fn(),
    ...over,
  };
  return { deps, track, recorder, rec: createRecorder(deps) };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createRecorder", () => {
  it("records, stops, joins the chunks into one clip and stops the microphone tracks", async () => {
    const { rec, track, recorder } = setup();
    expect(await rec.start()).toEqual({ ok: true });
    expect(recorder.start).toHaveBeenCalled();
    vi.advanceTimersByTime(4_000);
    const result = await rec.stop();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(await result.clip.text()).toBe("part one part two");
      expect(result.durationMs).toBe(4_000);
    }
    expect(track.stop).toHaveBeenCalled();
  });
  it("asks for the best supported type", async () => {
    const { deps, rec } = setup({ isTypeSupported: (t) => t === "audio/mp4" });
    await rec.start();
    expect(deps.createMediaRecorder).toHaveBeenCalledWith(expect.anything(), "audio/mp4");
  });
  it("stops itself at 15 s, stops the tracks and tells the caller", async () => {
    expect(MAX_CLIP_MS).toBe(15_000);
    const { rec, track, deps, recorder } = setup();
    await rec.start();
    vi.advanceTimersByTime(14_999);
    expect(recorder.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(recorder.stop).toHaveBeenCalledTimes(1);
    expect(track.stop).toHaveBeenCalled();
    expect(deps.onAutoStop).toHaveBeenCalledTimes(1);
    const result = await rec.stop();
    expect(result.ok && result.durationMs).toBe(15_000);
    expect(recorder.stop).toHaveBeenCalledTimes(1);
  });
  it("a manual stop cancels the 15 s timer", async () => {
    const { rec, deps } = setup();
    await rec.start();
    await rec.stop();
    vi.advanceTimersByTime(60_000);
    expect(deps.onAutoStop).not.toHaveBeenCalled();
  });
  it("says unsupported when there is no MediaRecorder, no type or no microphone API", async () => {
    expect(await setup({ createMediaRecorder: null }).rec.start()).toEqual({ ok: false, error: "unsupported" });
    expect(await setup({ isTypeSupported: () => false }).rec.start()).toEqual({ ok: false, error: "unsupported" });
    expect(await setup({ getUserMedia: null }).rec.start()).toEqual({ ok: false, error: "unsupported" });
  });
  it("says denied, calmly, when the microphone is refused, and starts nothing", async () => {
    const denied = new DOMException("no", "NotAllowedError");
    const { rec, recorder } = setup({ getUserMedia: vi.fn(async () => Promise.reject(denied)) });
    expect(await rec.start()).toEqual({ ok: false, error: "denied" });
    expect(recorder.start).not.toHaveBeenCalled();
  });
  it("says failed for another microphone error, and stops the tracks if the recorder cannot start", async () => {
    expect(await setup({ getUserMedia: vi.fn(async () => Promise.reject(new DOMException("x", "NotFoundError"))) }).rec.start()).toEqual({
      ok: false,
      error: "failed",
    });
    const { rec, track, recorder } = setup();
    recorder.start.mockImplementationOnce(() => {
      throw new Error("cannot");
    });
    expect(await rec.start()).toEqual({ ok: false, error: "failed" });
    expect(track.stop).toHaveBeenCalled();
  });
  it("reports a recording with no sound data as failed", async () => {
    const { rec, recorder } = setup();
    recorder.chunks = [];
    await rec.start();
    expect(await rec.stop()).toEqual({ ok: false, error: "failed" });
  });
  it("cancel stops the tracks and discards the clip without calling onAutoStop", async () => {
    const { rec, track, deps } = setup();
    await rec.start();
    rec.cancel();
    expect(track.stop).toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(deps.onAutoStop).not.toHaveBeenCalled();
    expect(await rec.stop()).toEqual({ ok: false, error: "failed" });
  });
  it("stop without start is a calm failure, not a throw", async () => {
    expect(await setup().rec.stop()).toEqual({ ok: false, error: "failed" });
  });
  it("a recorder error stops the tracks and fails the clip", async () => {
    const { rec, track, recorder } = setup();
    await rec.start();
    recorder.onerror?.({});
    expect(track.stop).toHaveBeenCalled();
    expect(await rec.stop()).toEqual({ ok: false, error: "failed" });
  });
});
