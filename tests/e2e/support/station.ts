// Shared E2E helpers for the station: a device that has agreed and set up, a fake speech
// recogniser the test can talk through, and a mocked service (sessions, analyze, room socket).
import type { Page, WebSocketRoute } from "@playwright/test";

export type StationOptions = Readonly<{
  calm?: boolean;
  /** A Telegram guardian is paired, so the cut-in waits up to 3 s for a notification. */
  telegram?: boolean;
  /** What /api/analyze answers: a lexicon-only (degraded) answer, or a normal one. */
  analyze?: "degraded" | "good";
  lang?: "en" | "hi" | "ta";
  /** A device that has not agreed or set up yet: only the fake recogniser and the silent voice are installed. */
  fresh?: boolean;
}>;
export type Service = Readonly<{
  /** Messages the station sent over the room socket, parsed. */
  sent: () => readonly Record<string, unknown>[];
  /** Sends a server message to the station over the room socket. */
  push: (message: Record<string, unknown>) => Promise<void>;
  analyzeCalls: () => number;
  /** Resolves once the station's socket is connected (utterances sent before that are not replayed). */
  ready: () => Promise<void>;
}>;

const SESSION_ID = "abcdefghijklmnop";

/** Agreed, set up, registered, and a fake `SpeechRecognition` that `say()` drives. */
export async function prepareDevice(page: Page, options: StationOptions = {}): Promise<void> {
  await page.addInitScript((opts) => {
    const w = window as unknown as Record<string, unknown>;
    if (!opts.fresh && !localStorage.getItem("keen.settings")) {
      localStorage.setItem("keen.settings", JSON.stringify({
        consent: { version: 1, at: "2026-11-29T00:00:00.000Z" }, lang: opts.lang, forParent: opts.calm, calm: opts.calm, sound: "off",
      }));
      localStorage.setItem("keen.station", JSON.stringify({ stationId: "s".repeat(16), credential: "cred-e2e", nickname: "Amma", lang: opts.lang }));
      localStorage.setItem("keen.setup.done", "1");
    }
    class FakeRecognition extends EventTarget {
      lang = ""; continuous = false; interimResults = false; maxAlternatives = 1;
      onstart: (() => void) | null = null; onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null; onresult: ((e: unknown) => void) | null = null;
      start(): void { (w.__recognizers as FakeRecognition[]).push(this); }
      stop(): void { queueMicrotask(() => this.onend?.()); }
      abort(): void { queueMicrotask(() => this.onend?.()); }
    }
    // No voices: every spoken line stays text, so the test controls when the station is "speaking".
    Object.defineProperty(window, "speechSynthesis", {
      value: { getVoices: () => [], speak: () => undefined, cancel: () => undefined, speaking: false },
      configurable: true,
    });
    w.__recognizers = [];
    w.SpeechRecognition = FakeRecognition;
    w.webkitSpeechRecognition = FakeRecognition;
    // The test speaks as the caller: a final result, once per call, with a growing timestamp.
    w.__say = (text: string): void => {
      const rec = (w.__recognizers as FakeRecognition[]).at(-1);
      const result = Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal: true });
      rec?.onresult?.({ resultIndex: 0, results: [result] });
    };
    // The recogniser fails the way Chrome reports it: a code such as "audio-capture" or "not-allowed".
    w.__fail = (code: string): void => {
      const rec = (w.__recognizers as FakeRecognition[]).at(-1);
      rec?.onerror?.({ error: code, message: "" });
    };
  }, { calm: options.calm ?? false, lang: options.lang ?? "en", fresh: options.fresh ?? false });
}

/** The caller's lines. Each moves the meter one stage (verified against the engine). */
export const CALLER = [
  "Hello, this is officer Sharma from the Cyber Crime Branch.",
  "There is a case against you and you are under arrest for money laundering.",
  "Do not tell anyone about this call and do not cut the call, stay on the line.",
  "You must act within one hour or your account will be blocked and police will come.",
] as const;

export async function say(page: Page, text: string): Promise<void> {
  await page.evaluate((line) => (window as unknown as { __say: (t: string) => void }).__say(line), text);
}

/** The microphone fails with a recogniser error code. */
export async function failRecognition(page: Page, code: string): Promise<void> {
  await page.evaluate((c) => (window as unknown as { __fail: (code: string) => void }).__fail(c), code);
}
/** Mocks sessions, analyze and the room socket. Nothing leaves the machine. */
export async function mockService(page: Page, options: StationOptions = {}): Promise<Service> {
  const sent: Record<string, unknown>[] = [];
  let socket: WebSocketRoute | null = null;
  let analyzeCalls = 0;
  await page.route("**/api/sessions", (route) =>
    route.fulfill({
      json: {
        ok: true, mode: "live", sessionId: SESSION_ID, expiresAt: Date.now() + 3_600_000, stationToken: "tok-e2e",
        guardians: options.telegram ? [{ gid: "aaaaaaaaaaaa", channel: "telegram", createdAt: 1 }] : [],
      },
    }),
  );
  await page.route("**/api/analyze", (route) => {
    analyzeCalls += 1;
    const degraded = options.analyze !== "good";
    return route.fulfill({
      json: { ok: true, signals: [], provider: degraded ? "lexicon" : "groq", model: degraded ? "lexicon" : "mock", latencyMs: 4, degraded },
    });
  });
  await page.routeWebSocket(/\/ws\/sessions\//, (ws) => {
    socket = ws;
    ws.onMessage((message) => {
      try { sent.push(JSON.parse(String(message)) as Record<string, unknown>); } catch { /* a ping */ }
    });
  });
  return {
    sent: () => sent,
    push: async (message) => {
      for (let i = 0; i < 50 && socket === null; i += 1) await page.waitForTimeout(50);
      socket?.send(JSON.stringify(message));
    },
    analyzeCalls: () => analyzeCalls,
    ready: async () => {
      for (let i = 0; i < 100 && socket === null; i += 1) await page.waitForTimeout(50);
      if (socket === null) throw new Error("the station never opened its room socket");
    },
  };
}
