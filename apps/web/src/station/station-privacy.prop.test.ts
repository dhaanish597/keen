import { fc, test } from "@fast-check/vitest";
import { describe, expect, vi } from "vitest";
import { createBrowserEffects } from "./effects.ts";
import { createRoom } from "./room.ts";
import { createStationRuntime } from "./runtime.ts";
import { STATION_KEY } from "../setup/stations-client.ts";
import { createMemoryPrivateStore } from "../private/store.ts";
import { FakeWebSocket } from "../switchboard/fake-websocket.ts";
import { memoryStorage } from "./test/fakes.ts";
import { EMPTY_MANIFEST } from "./lines.ts";

// P36, spy part: whatever a setup and a call do, nothing that leaves the station or is written, logged or
// kept holds the family's secret word or the bytes of the recorded clip.
const SID = "abcdefghijklmnop";
const SESSION = { ok: true, mode: "live", sessionId: SID, expiresAt: 9e12, stationToken: "tok", guardians: [{ gid: "aaaaaaaaaaaa", channel: "telegram", createdAt: 1 }] };
const ANALYZE = { ok: true, signals: [], provider: "groq", model: "m", latencyMs: 3, degraded: false };

// Words that cannot occur by chance in the protocol: a rare marker, then letters in each script.
const latin = fc.stringMatching(/^[a-z]{5,9}$/).map((w) => `zq${w}`);
const devanagari = fc.array(fc.integer({ min: 0x915, max: 0x939 }), { minLength: 3, maxLength: 6 }).map((cs) => `ज़${String.fromCodePoint(...cs)}`);
const tamil = fc.array(fc.integer({ min: 0xb95, max: 0xbb9 }), { minLength: 3, maxLength: 6 }).map((cs) => `ஶ${String.fromCodePoint(...cs)}`);
const secretWord = fc.oneof(latin, devanagari, tamil);

const filler = ["hello", "this is the cyber crime police", "you are under arrest", "send the money now", "do not tell your family", "please wait", "आप गिरफ्तार हैं", "நீங்கள் கைது", "my number is 98765", "43210 thank you", "ok"];
type Say = Readonly<{ before: string; mode: number; after: string; dt: number }>;
const says: fc.Arbitrary<Say> = fc.record({
  before: fc.constantFrom(...filler), after: fc.constantFrom(...filler), mode: fc.integer({ min: 0, max: 3 }), dt: fc.integer({ min: 0, max: 3_000 }),
});
const variant = (word: string, mode: number): string => (mode === 1 ? word.toUpperCase() : mode === 2 ? `${word.charAt(0).toUpperCase()}${word.slice(1)}` : word);
const calls = fc.record({ word: secretWord, steps: fc.array(says, { minLength: 1, maxLength: 8 }), hangup: fc.boolean(), clip: fc.stringMatching(/^[A-Z0-9]{12,20}$/) });

describe("P36 privacy of the orchestrator", () => {
  test.prop([calls], { numRuns: 60 })(
    "P36 · R5.3, R6.2, R6.3 no captured value holds the secret word or the family clip",
    async ({ word, steps, hangup, clip }) => {
      FakeWebSocket.reset();
      const captured: string[] = [];
      const local = memoryStorage();
      const session = memoryStorage();
      local.setItem(STATION_KEY, JSON.stringify({ stationId: "s".repeat(16), credential: "cred", nickname: "Amma", lang: "en" }));
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((name) => vi.spyOn(console, name).mockImplementation((...args: unknown[]) => void captured.push(JSON.stringify(args))));
      const fetchFn = (async (url: string, init?: RequestInit) => {
        captured.push(JSON.stringify([url, init?.headers ?? null, init?.body ?? null]));
        return new Response(JSON.stringify(url === "/api/sessions" ? SESSION : ANALYZE));
      }) as typeof fetch;
      const store = createMemoryPrivateStore();
      await store.putSecret({ has: true, word });
      await store.putVoice("family.keen", new Blob([clip]));
      let clock = 1_000;
      const room = createRoom({ fetchFn, storage: local, location: { protocol: "https:", host: "keen.test" }, WebSocketCtor: FakeWebSocket as never });
      const effects = createBrowserEffects({
        recognition: { pause: () => undefined, resume: () => undefined }, lang: () => "en", sound: () => "full", text: (key) => key,
        manifest: () => EMPTY_MANIFEST, hub: () => null, store: () => store, fetchFn, synth: null, now: () => clock, onSpeaking: () => undefined, vibrate: null,
      });
      const rt = createStationRuntime({ now: () => clock, lang: () => "en", room, fetchFn, sessionStorage: session, effects, newId: () => "id00000000000001" });
      try {
        rt.setSecretWord((await store.getSecret()).word);
        await rt.port.open("en");
        const socket = FakeWebSocket.instances[0];
        socket?.open();
        for (const step of steps) {
          clock += step.dt;
          rt.onFinal({ text: `${step.before} ${variant(word, step.mode)}, ${step.after}`, at: clock });
          clock += 1_300;
          rt.tick();
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        if (hangup) socket?.receive({ type: "hangup_request", id: "r1" });
        clock += 5_000;
        rt.tick();
        await new Promise((resolve) => setTimeout(resolve, 0));
        rt.reset();
        for (const frame of FakeWebSocket.instances.flatMap((s) => s.sent)) captured.push(frame);
        captured.push(...local.writes, ...session.writes);
        const text = captured.join("\n");
        const lower = text.toLowerCase();
        expect(lower).not.toContain(word.toLowerCase());
        expect(lower).not.toContain(word.normalize("NFD").toLowerCase());
        expect(text).not.toContain(clip);
        expect(text).not.toContain(btoa(clip));
        expect(captured.length).toBeGreaterThan(0);
      } finally {
        spies.forEach((spy) => spy.mockRestore());
        FakeWebSocket.reset();
      }
    },
  );
});
