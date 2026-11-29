// Replay and Graveyard end to end. The Worker is real (support/worker.ts): demo sessions, the room and
// the graveyard routes are its. Stand-ins: /api/analyze answers with a lexicon-only reply (no model is
// called), and speech synthesis is a fake that "speaks" at a fixed rate so the timing is the same on
// every machine. Requests that are limited per client get a random address, so reruns never hit a
// daily limit. Nothing here is compiled into the app.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page } from "@playwright/test";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const fakeIp = (): string => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;

/** Per word, a fake voice takes this long at rate 1. */
const MS_PER_WORD = 120;

export async function prepareReplayContext(context: BrowserContext): Promise<void> {
  await context.addInitScript((msPerWord) => {
    if (!localStorage.getItem("keen.settings")) {
      localStorage.setItem("keen.settings", JSON.stringify({
        consent: { version: 1, at: "2026-11-29T00:00:00.000Z" }, lang: "en", forParent: false, calm: false, sound: "calm",
      }));
    }
    class FakeUtterance {
      text: string; lang = ""; rate = 1; voice: unknown = null; onend: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null;
      constructor(text: string) { this.text = text; }
    }
    const spoken: string[] = [];
    (window as unknown as Record<string, unknown>).SpeechSynthesisUtterance = FakeUtterance;
    (window as unknown as Record<string, unknown>).__spoken = spoken;
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speaking: false,
        getVoices: () => ["en-IN", "hi-IN", "ta-IN"].map((lang) => ({ name: `Fake ${lang}`, lang, localService: true })),
        cancel: () => undefined,
        speak(u: FakeUtterance) {
          spoken.push(u.text);
          const words = u.text.trim().split(/\s+/).length;
          setTimeout(() => u.onend?.({}), Math.max(150, (words * msPerWord) / (u.rate || 1)));
        },
      },
    });
  }, MS_PER_WORD);
}

/** The model is never called: /api/analyze answers with a lexicon-only reply, as when the quota is gone. */
export async function answerAnalyze(page: Page): Promise<void> {
  await page.route("**/api/analyze", (route) =>
    route.fulfill({ json: { ok: true, signals: [], provider: "lexicon", model: "lexicon", latencyMs: 2, degraded: true } }),
  );
}

/** Forwards a request to the real Worker from a random address and returns its answer unchanged. */
export async function fromRandomClient(page: Page, pattern: string): Promise<void> {
  await page.route(pattern, async (route) => {
    const real = await route.fetch({ headers: { ...route.request().headers(), "cf-connecting-ip": fakeIp() } });
    await route.fulfill({ response: real });
  });
}

/** The owner token for the local Worker, from the environment or `apps/worker/.dev.vars`. Never printed. */
export function adminToken(): string | null {
  const fromEnv = process.env.E2E_GRAVEYARD_ADMIN_TOKEN;
  if (fromEnv) return fromEnv;
  try {
    const line = readFileSync(resolve(ROOT, "apps/worker/.dev.vars"), "utf8").split("\n").find((l) => l.startsWith("GRAVEYARD_ADMIN_TOKEN="));
    const value = line?.slice("GRAVEYARD_ADMIN_TOKEN=".length).trim().replace(/^["']|["']$/g, "");
    return value ? value : null;
  } catch {
    return null;
  }
}

export const spokenLines = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window as unknown as { __spoken: string[] }).__spoken ?? [])]);
