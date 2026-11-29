import { fc, test } from "@fast-check/vitest";
import { describe, expect, vi } from "vitest";
import { createBrowserEffects } from "./effects.ts";
import { createRoom } from "./room.ts";
import { createStationRuntime } from "./runtime.ts";
import { loadSecretInto } from "./secret-loader.ts";
import { STATION_KEY } from "../setup/stations-client.ts";
import { PrivateStoreError, createMemoryPrivateStore, type PrivateStore, type Secret } from "../private/store.ts";
import { FakeWebSocket } from "../switchboard/fake-websocket.ts";
import { memoryStorage } from "./test/fakes.ts";
import { EMPTY_MANIFEST } from "./lines.ts";

// P36, spy part: whatever a setup and a call do, nothing that leaves the station or is written, logged or
// kept holds the family's secret word (in any stored spelling) or the bytes of the recorded clip.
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

type Final = Readonly<{ text: string; dt: number }>;
type Call = Readonly<{ secret: Secret; unreadable: boolean; finals: readonly Final[]; hangup: boolean; clip: string }>;
type Outcome = Readonly<{ text: string; analyzeCalls: number; utteranceFrames: number }>;

const brokenStore = (store: PrivateStore): PrivateStore => ({
  ...store,
  getSecret: async () => {
    throw new PrivateStoreError("failed", "The recording could not be read or saved.");
  },
});

/** Runs a call end to end through the real runtime and returns everything that left or was written. */
async function runCall(call: Call): Promise<Outcome> {
  FakeWebSocket.reset();
  const captured: string[] = [];
  const local = memoryStorage();
  const session = memoryStorage();
  let analyzeCalls = 0;
  local.setItem(STATION_KEY, JSON.stringify({ stationId: "s".repeat(16), credential: "cred", nickname: "Amma", lang: "en" }));
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((name) => vi.spyOn(console, name).mockImplementation((...args: unknown[]) => void captured.push(JSON.stringify(args))));
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (url === "/api/analyze") analyzeCalls += 1;
    captured.push(JSON.stringify([url, init?.headers ?? null, init?.body ?? null]));
    return new Response(JSON.stringify(url === "/api/sessions" ? SESSION : ANALYZE));
  }) as typeof fetch;
  const store = createMemoryPrivateStore();
  await store.putSecret(call.secret);
  await store.putVoice("family.keen", new Blob([call.clip]));
  let clock = 1_000;
  const room = createRoom({ fetchFn, storage: local, location: { protocol: "https:", host: "keen.test" }, WebSocketCtor: FakeWebSocket as never });
  const effects = createBrowserEffects({
    recognition: { pause: () => undefined, resume: () => undefined }, lang: () => "en", sound: () => "full", text: (key) => key,
    manifest: () => EMPTY_MANIFEST, hub: () => null, store: () => store, fetchFn, synth: null, now: () => clock, onSpeaking: () => undefined, vibrate: null,
  });
  const rt = createStationRuntime({ now: () => clock, lang: () => "en", room, fetchFn, sessionStorage: session, effects, newId: () => "id00000000000001" });
  try {
    await loadSecretInto(rt, call.unreadable ? brokenStore(store) : store, { wait: async () => undefined });
    await rt.port.open("en");
    const socket = FakeWebSocket.instances[0];
    socket?.open();
    for (const final of call.finals) {
      clock += final.dt;
      rt.onFinal({ text: final.text, at: clock });
      clock += 1_300;
      rt.tick();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (call.hangup) socket?.receive({ type: "hangup_request", id: "r1" });
    clock += 5_000;
    rt.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    rt.reset();
    const frames = FakeWebSocket.instances.flatMap((s) => s.sent);
    captured.push(...frames, ...local.writes, ...session.writes);
    const utteranceFrames = frames.filter((frame) => frame.includes('"type":"utterance"')).length;
    return { text: captured.join("\n"), analyzeCalls, utteranceFrames };
  } finally {
    spies.forEach((spy) => spy.mockRestore());
    FakeWebSocket.reset();
  }
}

const spellingsOf = (secret: Secret): readonly string[] => [secret.word, secret.hindi, secret.tamil].filter((s): s is string => typeof s === "string");
const holdsSpelling = (text: string, spelling: string): boolean => {
  const lower = text.toLowerCase();
  return lower.includes(spelling.toLowerCase()) || lower.includes(spelling.normalize("NFD").toLowerCase());
};
const clipArb = fc.stringMatching(/^[A-Z0-9]{12,20}$/);
const says2finals = (items: readonly Say[], word: string): readonly Final[] =>
  items.map((step) => ({ text: `${step.before} ${variant(word, step.mode)}, ${step.after}`, dt: step.dt }));

describe("P36 privacy of the orchestrator", () => {
  const calls = fc.record({ word: secretWord, steps: fc.array(says, { minLength: 1, maxLength: 8 }), hangup: fc.boolean(), clip: clipArb });
  test.prop([calls], { numRuns: 60 })(
    "P36 · R5.3, R6.2, R6.3 no captured value holds the secret word or the family clip",
    async ({ word, steps, hangup, clip }) => {
      const out = await runCall({ secret: { has: true, word }, unreadable: false, finals: says2finals(steps, word), hangup, clip });
      expect(holdsSpelling(out.text, word)).toBe(false);
      expect(out.text).not.toContain(clip);
      expect(out.text).not.toContain(btoa(clip));
      expect(out.text.length).toBeGreaterThan(0);
    },
  );

  // H1 (bugfix-secret-word-mask): the word is heard in another script, misspelt, split across finals, or the store is unreadable.
  const threeSpellings = fc.record({ word: latin, hindi: devanagari, tamil });
  test.prop([threeSpellings, fc.constantFrom("hindi", "tamil"), fc.array(says, { minLength: 1, maxLength: 5 }), clipArb], { numRuns: 50 })(
    "P36 · R6.3 H1 a word heard in another script it was stored in is not captured",
    async (spellings, heardAs, steps, clip) => {
      const secret: Secret = { has: true, ...spellings };
      const spoken = heardAs === "hindi" ? spellings.hindi : spellings.tamil;
      const out = await runCall({ secret, unreadable: false, finals: says2finals(steps, spoken), hangup: false, clip });
      for (const spelling of spellingsOf(secret)) expect(holdsSpelling(out.text, spelling)).toBe(false);
    },
  );

  const edit = fc.record({ kind: fc.constantFrom("replace", "insert", "delete", "swap"), at: fc.nat({ max: 12 }), letter: fc.constantFrom(..."abcdefghijklmnopqrstuvwxy") });
  const misspell = (word: string, e: { kind: string; at: number; letter: string }): string => {
    const chars = [...word];
    const i = 2 + (e.at % (chars.length - 2));
    if (e.kind === "replace") chars[i] = e.letter;
    else if (e.kind === "insert") chars.splice(i, 0, e.letter);
    else if (e.kind === "delete") chars.splice(i, 1);
    else if (i + 1 < chars.length) [chars[i], chars[i + 1]] = [chars[i + 1] as string, chars[i] as string];
    return chars.join("");
  };
  test.prop([latin.filter((w) => w.length >= 7), edit, fc.array(says, { minLength: 1, maxLength: 5 }), clipArb], { numRuns: 60 })(
    "P36 · R6.3 H1 a word with one wrong letter (5 letters or more) is not captured",
    async (word, e, steps, clip) => {
      const heard = misspell(word, e);
      const out = await runCall({ secret: { has: true, word }, unreadable: false, finals: says2finals(steps, heard), hangup: false, clip });
      expect(holdsSpelling(out.text, word)).toBe(false);
      expect(holdsSpelling(out.text, heard)).toBe(false);
    },
  );

  // A pause of 2 s or more between the halves releases the first half (hold-back limit, bugfix.md Expected 4), so dt stays under 600 ms.
  test.prop([latin, latin, fc.constantFrom(...filler), fc.constantFrom(...filler), fc.integer({ min: 0, max: 600 }), clipArb], { numRuns: 60 })(
    "P36 · R6.3 H1 a two-word secret split across two finals is not captured",
    async (first, second, before, after, dt, clip) => {
      const word = `${first} ${second}`;
      const finals: readonly Final[] = [{ text: `${before} ${first}`, dt: 0 }, { text: `${second} ${after}`, dt }];
      const out = await runCall({ secret: { has: true, word }, unreadable: false, finals, hangup: false, clip });
      expect(holdsSpelling(out.text, first)).toBe(false);
      expect(holdsSpelling(out.text, second)).toBe(false);
    },
  );

  test.prop([secretWord, fc.array(says, { minLength: 1, maxLength: 6 }), clipArb], { numRuns: 40 })(
    "P36 · R6.3 H1 while the stored word cannot be read, no text and no analyze call leave the station",
    async (word, steps, clip) => {
      const out = await runCall({ secret: { has: true, word }, unreadable: true, finals: says2finals(steps, word), hangup: false, clip });
      expect(holdsSpelling(out.text, word)).toBe(false);
      expect(out.utteranceFrames).toBe(0);
      expect(out.analyzeCalls).toBe(0);
    },
  );
});
