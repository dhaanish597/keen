// Séance end to end: a real Worker (wrangler dev, local D1 and Durable Objects) behind the Vite
// proxy. One page plays the station (a socket opened from the page, so the Origin check passes),
// another is the demo guardian in a second tab. Nothing here is mocked except that no model is called.
import { spawn, type ChildProcess } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const WORKER = "http://127.0.0.1:8787";
let child: ChildProcess | null = null;
async function healthy(): Promise<boolean> {
  try {
    return (await fetch(`${WORKER}/api/health`, { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
}
/** Uses a Worker already on :8787, or starts one and waits for it. */
export async function ensureWorker(): Promise<void> {
  if (await healthy()) return;
  child = spawn(resolve(ROOT, "apps/worker/node_modules/.bin/wrangler"), ["dev", "--port", "8787", "--ip", "127.0.0.1"], {
    cwd: resolve(ROOT, "apps/worker"), stdio: "ignore", detached: false,
  });
  for (let i = 0; i < 90; i += 1) {
    if (await healthy()) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("the local Worker did not start on :8787");
}
export function stopWorker(): void {
  child?.kill();
  child = null;
}
export type Demo = Readonly<{ sessionId: string; stationToken: string; path: string; hash: string }>;
const fakeIp = (): string => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
/** `POST /api/sessions` in demo mode, from a random address so the daily limit never blocks a rerun. */
export async function createDemo(request: APIRequestContext): Promise<Demo> {
  const response = await request.post("/api/sessions", { data: { mode: "demo", lang: "en" }, headers: { "cf-connecting-ip": fakeIp() } });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { sessionId: string; stationToken: string; demoGuardianUrl: string };
  const url = new URL(body.demoGuardianUrl);
  return { sessionId: body.sessionId, stationToken: body.stationToken, path: url.pathname, hash: url.hash };
}
/** The station side: opens the room socket from a page, acks every hang-up request, and sends on demand. */
export async function openStation(page: Page, demo: Demo): Promise<void> {
  await page.goto("/pair");
  await page.evaluate(({ sessionId, token }) => {
    const scheme = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${scheme}//${location.host}/ws/sessions/${sessionId}?role=station`, ["keen.v1", `keen.token.${token}`]);
    const state = { socket, hangups: 0, n: 0, open: false };
    (window as unknown as { __station: typeof state }).__station = state;
    socket.addEventListener("open", () => { state.open = true; });
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as { type: string; id?: string };
      if (message.type === "hangup_request" && message.id) {
        state.hangups += 1;
        socket.send(JSON.stringify({ type: "ack", id: `ack${state.n++}`, ref: message.id }));
      }
    });
  }, { sessionId: demo.sessionId, token: demo.stationToken });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __station: { open: boolean } }).__station.open)).toBe(true);
}
type Send = Record<string, unknown>;
export async function stationSend(page: Page, message: Send): Promise<void> {
  await page.evaluate((m) => {
    const s = (window as unknown as { __station: { socket: WebSocket; n: number } }).__station;
    s.socket.send(JSON.stringify({ id: `m${s.n++}`, ...m }));
  }, message);
}
export const stationHangups = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __station: { hangups: number } }).__station.hangups);
const EXPLAIN = ["explain.none"] as const;
export const verdict = (stage: 0 | 1 | 2 | 3 | 4 | 5, risk: number): Send => ({
  type: "verdict", verdict: { stage, risk, cutIn: stage >= 3, keen: stage === 5, explanation: [...EXPLAIN], signalTypes: [] },
});
export const say = (page: Page, text: string, t: number): Promise<void> => stationSend(page, { type: "utterance", t, text });
export const alert = (page: Page, stage: 3 | 4 | 5): Promise<void> => stationSend(page, { type: "alert", event: stage === 5 ? "keen" : "taar", stage });
/** The guardian's tab: the demo link, as Replay opens it. */
export async function openGuardian(context: BrowserContext, demo: Demo): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${demo.path}${demo.hash}`);
  return page;
}
