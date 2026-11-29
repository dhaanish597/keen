// A real station page joined to a real demo room, and a guardian page that can hold its own
// acknowledgements back. The Worker is real (support/worker.ts); the only stand-ins are
//   - /api/analyze, answered by the test with a lexicon-only reply, so no model is called, and
//   - /api/sessions, which asks the real Worker for a demo session (it is the only kind that comes
//     with a guardian link a test can open) and hands the station the part of the answer it reads.
// Speech is the fake recogniser from support/station.ts. Nothing here is compiled into the app.
import type { BrowserContext, Page, WebSocketRoute } from "@playwright/test";
import { expect } from "@playwright/test";
import { prepareDevice, type StationOptions } from "./station";
const fakeIp = (): string => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
export type DemoStation = Readonly<{
  page: Page;
  /** The demo guardian link (path and fragment) once the station has opened its session. */
  guardianUrl: () => Promise<string>;
}>;
/** The station at `/`, set up and listening, on a demo room of the real Worker. */
export async function listenOnDemoRoom(page: Page, options: StationOptions = {}): Promise<DemoStation> {
  await prepareDevice(page, options);
  let guardianUrl: string | null = null;
  await page.route("**/api/analyze", (route) =>
    route.fulfill({ json: { ok: true, signals: [], provider: "lexicon", model: "lexicon", latencyMs: 2, degraded: true } }),
  );
  await page.route("**/api/sessions", async (route) => {
    const real = await route.fetch({ postData: JSON.stringify({ mode: "demo", lang: options.lang ?? "en" }), headers: { ...route.request().headers(), "cf-connecting-ip": fakeIp() } });
    const demo = (await real.json()) as { sessionId: string; stationToken: string; expiresAt: number; demoGuardianUrl: string };
    const url = new URL(demo.demoGuardianUrl);
    guardianUrl = `${url.pathname}${url.hash}`;
    await route.fulfill({ json: { ok: true, mode: "live", sessionId: demo.sessionId, expiresAt: demo.expiresAt, stationToken: demo.stationToken, guardians: [] } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
  return {
    page,
    guardianUrl: async () => {
      await expect.poll(() => guardianUrl, { message: "the station never opened a session" }).not.toBeNull();
      return guardianUrl as unknown as string;
    },
  };
}
export type AckGate = Readonly<{
  /** From now on, acknowledgements the guardian sends stay on its page. */
  hold: () => void;
  /** Sends every held acknowledgement to the Worker and stops holding. */
  release: () => void;
  held: () => number;
}>;
/** The guardian's second tab, in the same browser context. A socket in between can hold acks back. */
export async function openGuardianTab(context: BrowserContext, url: string): Promise<Readonly<{ page: Page; gate: AckGate }>> {
  const page = await context.newPage();
  const queue: string[] = [];
  let holding = false;
  let server: WebSocketRoute | null = null;
  await page.routeWebSocket(/\/ws\/sessions\//, (ws) => {
    const upstream = ws.connectToServer();
    server = upstream;
    ws.onMessage((message) => {
      const text = String(message);
      if (holding && isAck(text)) queue.push(text);
      else upstream.send(text);
    });
    upstream.onMessage((message) => ws.send(message));
    ws.onClose((code, reason) => void upstream.close({ code, reason }));
    upstream.onClose((code, reason) => void ws.close({ code, reason }));
  });
  await page.goto(url);
  const gate: AckGate = {
    hold: () => { holding = true; },
    release: () => {
      holding = false;
      for (const text of queue.splice(0)) server?.send(text);
    },
    held: () => queue.length,
  };
  return { page, gate };
}
function isAck(text: string): boolean {
  try {
    return (JSON.parse(text) as { type?: unknown }).type === "ack";
  } catch {
    return false;
  }
}
/** Holds the pointer on a button for `ms`, then lets go (the station's hold-to-close controls). */
export async function holdButton(page: Page, name: RegExp, ms: number): Promise<void> {
  const box = await page.getByRole("button", { name }).boundingBox();
  if (box === null) throw new Error("the hold button is not on the screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}
