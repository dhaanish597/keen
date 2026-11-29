// Records the family voice line in the browser. The clip goes to the private store and nowhere else.
export const MAX_CLIP_MS = 15_000;

const MIME_ORDER = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"] as const;

/** The first supported container, best first, or null when MediaRecorder has none of them. */
export function pickMimeType(isTypeSupported: (type: string) => boolean): string | null {
  return MIME_ORDER.find((type) => isTypeSupported(type)) ?? null;
}

export type RecorderError = "unsupported" | "denied" | "failed";
export type StartResult = Readonly<{ ok: true }> | Readonly<{ ok: false; error: RecorderError }>;
export type RecordResult =
  | Readonly<{ ok: true; clip: Blob; durationMs: number }>
  | Readonly<{ ok: false; error: RecorderError }>;

export interface MediaRecorderLike {
  readonly state: string;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
  start(): void;
  stop(): void;
}

export type RecorderDeps = Readonly<{
  isTypeSupported: (type: string) => boolean;
  getUserMedia: (() => Promise<MediaStream>) | null;
  createMediaRecorder: ((stream: MediaStream, mimeType: string) => MediaRecorderLike) | null;
  now: () => number;
  /** Called when the 15 s limit stops the recording; call `stop()` for the clip. */
  onAutoStop: () => void;
}>;

export interface Recorder {
  start(): Promise<StartResult>;
  /** Resolves with the clip. Safe to call again after an automatic stop. */
  stop(): Promise<RecordResult>;
  cancel(): void;
}

type Session = {
  stream: MediaStream;
  recorder: MediaRecorderLike;
  chunks: Blob[];
  startedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  result: Promise<RecordResult>;
  finish: (result: RecordResult) => void;
  stopping: boolean;
  mime: string;
};

const FAILED: RecordResult = { ok: false, error: "failed" };

function stopTracks(session: Session): void {
  for (const track of session.stream.getTracks()) track.stop();
}

function stopSession(session: Session, deps: RecorderDeps, auto: boolean): void {
  if (session.stopping) return;
  session.stopping = true;
  if (session.timer !== null) clearTimeout(session.timer);
  session.timer = null;
  const durationMs = Math.min(MAX_CLIP_MS, deps.now() - session.startedAt);
  session.recorder.onstop = () => {
    stopTracks(session);
    const clip = new Blob(session.chunks, { type: session.mime });
    session.finish(clip.size > 0 ? { ok: true, clip, durationMs } : FAILED);
  };
  session.recorder.stop();
  if (auto) deps.onAutoStop();
}

function abortSession(session: Session): void {
  session.stopping = true;
  if (session.timer !== null) clearTimeout(session.timer);
  session.timer = null;
  stopTracks(session);
  session.finish(FAILED);
}

function newSession(stream: MediaStream, recorder: MediaRecorderLike, mime: string, startedAt: number): Session {
  let finish: (result: RecordResult) => void = () => undefined;
  const result = new Promise<RecordResult>((resolve) => {
    finish = resolve;
  });
  return { stream, recorder, chunks: [], startedAt, timer: null, result, finish, stopping: false, mime };
}

async function openStream(deps: RecorderDeps): Promise<MediaStream | RecorderError> {
  try {
    return await (deps.getUserMedia as () => Promise<MediaStream>)();
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    return name === "NotAllowedError" || name === "SecurityError" ? "denied" : "failed";
  }
}

export function createRecorder(deps: RecorderDeps): Recorder {
  let session: Session | null = null;
  return {
    async start() {
      const mime = pickMimeType(deps.isTypeSupported);
      if (!deps.getUserMedia || !deps.createMediaRecorder || mime === null) return { ok: false, error: "unsupported" };
      const stream = await openStream(deps);
      if (typeof stream === "string") return { ok: false, error: stream };
      const recorder = deps.createMediaRecorder(stream, mime);
      const current = newSession(stream, recorder, mime, deps.now());
      recorder.ondataavailable = (event) => void current.chunks.push(event.data);
      recorder.onerror = () => abortSession(current);
      try {
        recorder.start();
      } catch {
        stopTracks(current);
        return { ok: false, error: "failed" };
      }
      current.timer = setTimeout(() => stopSession(current, deps, true), MAX_CLIP_MS);
      session = current;
      return { ok: true };
    },
    stop() {
      if (session === null) return Promise.resolve(FAILED);
      stopSession(session, deps, false);
      return session.result;
    },
    cancel() {
      if (session !== null) abortSession(session);
    },
  };
}
