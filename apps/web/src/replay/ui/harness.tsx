// A Replay page wired to fakes, shared by the Replay tests: a fetch that answers sessions and analyze,
// a socket the test opens, a caller voice that ends at once, and station effects the test finishes.
import { act, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { z } from "zod";
import { Announcer } from "../../a11y/Announcer.tsx";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { fakeEffects, memoryStorage, type FakeEffects } from "../../station/test/fakes.ts";
import { FakeWebSocket } from "../../switchboard/fake-websocket.ts";
import type { CallerVoice } from "../caller-voice.ts";
import { DEMO_SCRIPTS } from "../scripts.ts";
import type { UseReplayOptions } from "../useReplay.ts";
import ReplayPage from "./ReplayPage.tsx";

export const SID = "abcdefghijklmnop";
export const DEMO_URL = `https://keen.example/seance/${SID}#t=guardian-demo-token`;
const demo = { ok: true, mode: "demo", sessionId: SID, expiresAt: 9e12, stationToken: "tok-demo", demoGuardianUrl: DEMO_URL };
const lexicon = { ok: true, signals: [], provider: "lexicon", model: "lexicon", latencyMs: 3, degraded: true };

export type Calls = { url: string; body: unknown; auth: string | null }[];
export type Harness = Readonly<{
  calls: Calls; fx: FakeEffects; openWindow: ReturnType<typeof vi.fn>; copy: ReturnType<typeof vi.fn>;
  options: UseReplayOptions; analyzeCalls: () => number; localStorageReads: string[];
}>;

export function makeHarness(over: { sessions?: () => Response; analyze?: () => Response } = {}): Harness {
  const calls: Calls = [];
  const fx = fakeEffects();
  const openWindow = vi.fn();
  const copy = vi.fn(async () => undefined);
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, body: init?.body ? z.unknown().parse(JSON.parse(String(init.body))) : null, auth: headers.authorization ?? null });
    if (url === "/api/sessions") return over.sessions?.() ?? new Response(JSON.stringify(demo));
    if (url === "/api/graveyard") return new Response(JSON.stringify({ ok: true, id: "AbCdEfGhIjKl", status: "pending" }), { status: 201 });
    if (url === "/api/analyze") return over.analyze?.() ?? new Response(JSON.stringify(lexicon));
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  const voice: CallerVoice = { speak: async () => ({ spoken: false }), cancel: () => undefined, hasVoice: () => true };
  const localStorageReads: string[] = [];
  return {
    calls, fx, openWindow, copy, localStorageReads,
    analyzeCalls: () => calls.filter((c) => c.url === "/api/analyze").length,
    options: { fetchFn, WebSocketCtor: FakeWebSocket as never, voice, effects: fx, openWindow, endGraceMs: 10 },
  };
}

export function renderReplay(h: Harness, scripts = DEMO_SCRIPTS.scripts) {
  const store = createSettingsStore(memoryStorage());
  store.update({ lang: "en", sound: "off" });
  return render(
    <AppProviders store={store}>
      <Announcer />
      <ReplayPage scripts={scripts} options={h.options} />
    </AppProviders>,
  );
}

/** Advances fake time in 100 ms steps, finishing the station's spoken lines as they start. */
export async function runFor(h: Harness, ms: number): Promise<void> {
  for (let elapsed = 0; elapsed < ms; elapsed += 100) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
      h.fx.finish();
    });
  }
}
/** What the screen's one polite region says right now ("" once it has cleared). */
export const announced = (): string => document.querySelector("[data-announcer]")?.textContent ?? "";
/** The visible text node, not the Announcer's copy of it. */
export const shown = (text: string | RegExp): HTMLElement => screen.getByText(text, { ignore: "[data-announcer], script, style" });
