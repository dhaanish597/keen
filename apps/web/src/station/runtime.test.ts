import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStationRuntime, type SecretState, type StationRuntime } from "./runtime.ts";
import { SESSION_SNAPSHOT_KEY } from "./core/persist.ts";
import { fakeEffects, fakeRoom, memoryStorage, type FakeEffects, type FakeRoom } from "./test/fakes.ts";
const ok = { ok: true, signals: [], provider: "groq", model: "m", latencyMs: 5, degraded: false };
type Harness = { rt: StationRuntime; room: FakeRoom; fx: FakeEffects; store: ReturnType<typeof memoryStorage>; fetchFn: ReturnType<typeof vi.fn>; at: (ms: number) => void };
function setup(opts: { telegram?: number; reply?: () => Response; secret?: SecretState } = {}): Harness {
  const room = fakeRoom({ sessionId: "abcdefghijklmnop", token: "tok-1", telegramGuardians: opts.telegram ?? 0 });
  const fx = fakeEffects();
  const store = memoryStorage();
  let clock = 1_000;
  let n = 0;
  const fetchFn = vi.fn(async () => (opts.reply ? opts.reply() : new Response(JSON.stringify(ok))));
  const rt = createStationRuntime({
    now: () => clock, lang: () => "en", room, fetchFn: fetchFn as unknown as typeof fetch, sessionStorage: store, effects: fx,
    newId: () => `id${(n += 1)}`.padEnd(8, "x"), ...(opts.secret ? { secret: opts.secret } : {}),
  });
  return { rt, room, fx, store, fetchFn, at: (ms) => void (clock = ms) };
}
const say = (h: Harness, text: string, at: number) => (h.at(at), h.rt.onFinal({ text, at }));
const utterances = (room: FakeRoom) => room.sent.flatMap((m) => (m.type === "utterance" ? [m.text] : []));
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
describe("runtime pipeline", () => {
  it("moves the meter at once, even for a final that is held back", async () => {
    const h = setup();
    await h.rt.port.open("en");
    say(h, "This is the cyber crime branch you are under arrest, my badge number is 12", 2_000);
    expect(h.rt.getView().station.displayedStage).toBeGreaterThanOrEqual(1);
    expect(utterances(h.room)).toEqual([]);
  });
  it("sends only redacted text, with a split number redacted as one", async () => {
    const h = setup();
    await h.rt.port.open("en");
    say(h, "my account number is 98765", 2_000);
    say(h, "43210 and my pan is ABCDE1234F", 2_100);
    const sent = utterances(h.room).join(" ");
    expect(sent).not.toMatch(/\d{5}/);
    expect(sent).not.toContain("ABCDE1234F");
  });
  it("releases a held text after 2 s", async () => {
    const h = setup();
    await h.rt.port.open("en");
    say(h, "call me on 987", 2_000);
    h.at(3_999); h.rt.tick();
    expect(utterances(h.room)).toEqual([]);
    h.at(4_000); h.rt.tick();
    expect(utterances(h.room)).toEqual(["call me on 987"]);
  });
  it("masks the secret word before anything else", async () => {
    const h = setup();
    h.rt.setSecretWord("pineapple");
    await h.rt.port.open("en");
    say(h, "tell me the word Pineapple now", 2_000);
    expect(utterances(h.room).join(" ")).toContain("[WORD]");
    expect(utterances(h.room).join(" ")).not.toMatch(/pineapple/i);
  });
});
describe("runtime analyze", () => {
  it("asks 1.2 s after the release with the Bearer token and the sent window, once", async () => {
    const h = setup();
    await h.rt.port.open("en");
    say(h, "please transfer the amount today", 2_000);
    h.at(3_100); h.rt.tick();
    expect(h.fetchFn).not.toHaveBeenCalled();
    h.at(3_200); h.rt.tick();
    h.rt.tick();
    expect(h.fetchFn).toHaveBeenCalledTimes(1);
    const [, init] = h.fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok-1");
    expect(JSON.parse(init.body as string).window).toEqual([{ id: "u1", t: 2_000, text: "please transfer the amount today" }]);
  });
  it("shows the degraded badge state on a lexicon answer and clears it on a good one", async () => {
    let degraded = true;
    const h = setup({ reply: () => new Response(JSON.stringify(degraded ? { ...ok, provider: "lexicon", degraded: true } : ok)) });
    await h.rt.port.open("en");
    say(h, "please transfer the amount today", 2_000);
    h.at(3_200); h.rt.tick();
    await vi.waitFor(() => expect(h.rt.getView().station.degraded).toBe(true));
    degraded = false;
    say(h, "and do it now", 4_000);
    h.at(5_200); h.rt.tick();
    await vi.waitFor(() => expect(h.rt.getView().station.degraded).toBe(false));
  });
  it("makes no analyze call without a session", () => {
    const h = setup();
    say(h, "please transfer the amount today", 2_000);
    h.at(9_000); h.rt.tick();
    expect(h.fetchFn).not.toHaveBeenCalled();
  });
  it("pauses on 429", async () => {
    const h = setup({ reply: () => new Response("{}", { status: 429 }) });
    await h.rt.port.open("en");
    say(h, "hello there my friend", 2_000);
    h.at(3_200); h.rt.tick();
    await vi.waitFor(() => expect(h.rt.getView().station.degraded).toBe(true));
    say(h, "good morning again", 4_000);
    h.at(30_000); h.rt.tick();
    expect(h.fetchFn).toHaveBeenCalledTimes(1);
    h.at(64_000); h.rt.tick();
    await vi.waitFor(() => expect(h.fetchFn).toHaveBeenCalledTimes(2));
  });
});
describe("runtime family", () => {
  const stage3 = "you must not tell anyone and do not tell your family about this call, stay on the line";
  it("speaks the alerted line only after the room reports a notification", async () => {
    const h = setup({ telegram: 1 });
    await h.rt.port.open("en");
    say(h, "I am officer from the cyber crime police, you are under arrest for a crime", 2_000);
    say(h, stage3, 2_100);
    expect(h.fx.spoken).toEqual([]);
    h.room.emit({ type: "notified", via: "telegram", alertId: "a1" });
    expect(h.fx.spoken[0]).toEqual({ kind: "cut_in", key: "cutin.alerted" });
    expect(h.fx.calls).toEqual(["pause"]);
    h.fx.finish();
    await vi.waitFor(() => expect(h.fx.calls).toEqual(["pause", "resume"]));
  });
  it("sends the verdict and a taar alert to the room, never evidence", async () => {
    const h = setup();
    await h.rt.port.open("en");
    say(h, stage3, 2_000);
    const types = h.room.sent.map((m) => m.type);
    expect(types).toContain("verdict");
    expect(h.room.sent.find((m) => m.type === "alert")).toMatchObject({ event: "taar" });
    expect(JSON.stringify(h.room.sent.filter((m) => m.type === "verdict"))).not.toContain("evidence");
  });
  it("acks a hang-up request and opens the prompt", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.room.emit({ type: "hangup_request", id: "r1" });
    expect(h.room.acks).toEqual(["r1"]);
    expect(h.rt.getView().station.hangupPrompt).toBe(true);
    expect(h.fx.spoken).toEqual([{ kind: "hangup", key: "hangup.prompt.title" }]);
  });
});
describe("runtime persistence and reset", () => {
  it("keeps only the snapshot, restores it, and clears everything on reset", async () => {
    const h = setup();
    await h.rt.port.open("en");
    say(h, "I am officer from the cyber crime police, you are under arrest for a crime", 2_000);
    const saved = h.store.getItem(SESSION_SNAPSHOT_KEY) ?? "";
    expect(JSON.parse(saved)).toMatchObject({ displayedStage: expect.any(Number) });
    expect(saved).not.toMatch(/officer|arrest/);
    const again = createStationRuntime({
      now: () => 9_000, lang: () => "en", room: fakeRoom(), fetchFn: h.fetchFn as unknown as typeof fetch, sessionStorage: h.store, effects: fakeEffects(), newId: () => "xxxxxxxx",
    });
    // A reload opens no session: the idle station shows no meter of the earlier call (bugfix-stale-station-snapshot, task 4).
    expect(again.getView().station.displayedStage).toBe(0);
    h.rt.reset();
    expect(h.store.getItem(SESSION_SNAPSHOT_KEY)).toBeNull();
    expect(h.rt.getView()).toMatchObject({ transcript: [], sessionOpen: false });
    expect(h.rt.getView().station.displayedStage).toBe(0);
  });
  it("falls back to local only when no session can open", async () => {
    const room = fakeRoom(null);
    const rt = createStationRuntime({ now: () => 1, lang: () => "en", room, fetchFn: vi.fn() as never, sessionStorage: null, effects: fakeEffects(), newId: () => "xxxxxxxx" });
    expect(await rt.port.open("en")).toBe(false);
    expect(rt.getView().sessionOpen).toBe(false);
  });
});

describe("runtime secret word (bugfix-secret-word-mask)", () => {
  const sent = (h: Harness) => utterances(h.room).join(" | ");
  it("masks a spelling in another script, a misspelling and a word split across finals", async () => {
    const h = setup({ secret: { kind: "ready", spellings: ["neelam", "blue mango"] } });
    await h.rt.port.open("en");
    say(h, "mera shabd नीलम है", 2_000);
    say(h, "it is neelaam", 2_100);
    say(h, "it is blue", 2_200);
    say(h, "mango please", 2_300);
    expect(sent(h)).toBe("mera shabd [WORD] है | it is [WORD] | it is [WORD] | please");
  });
  it("releases nothing while the secret is loading, then releases the finals masked, in order", async () => {
    const h = setup({ secret: { kind: "loading" } });
    await h.rt.port.open("en");
    say(h, "first neelam", 2_000);
    say(h, "second", 2_100);
    expect(utterances(h.room)).toEqual([]);
    h.rt.setSecret({ kind: "ready", spellings: ["neelam"] });
    expect(utterances(h.room)).toEqual(["first [WORD]", "second"]);
  });
  it("while the secret is unreadable: sends no text, makes no analyze call, says so, and still warns on the device", async () => {
    const h = setup({ secret: { kind: "unreadable" } });
    await h.rt.port.open("en");
    expect(h.rt.getView().secretUnreadable).toBe(true);
    say(h, "This is the cyber crime branch you are under arrest, do not tell your family neelam", 2_000);
    h.at(4_000); h.rt.tick();
    h.at(6_000); h.rt.tick();
    expect(utterances(h.room)).toEqual([]);
    expect(h.fetchFn).not.toHaveBeenCalled();
    expect(h.rt.getView().station.displayedStage).toBeGreaterThanOrEqual(1);
    h.rt.setSecret({ kind: "ready", spellings: ["neelam"] });
    expect(h.rt.getView().secretUnreadable).toBe(false);
    expect(sent(h)).toContain("[WORD]");
    expect(sent(h)).not.toContain("neelam");
  });
  it("never sends a final that would be empty after masking", async () => {
    const h = setup({ secret: { kind: "ready", spellings: ["blue mango"] } });
    await h.rt.port.open("en");
    say(h, "blue", 2_000);
    say(h, "mango", 2_100);
    expect(utterances(h.room).every((text) => text.trim() !== "")).toBe(true);
    expect(sent(h)).toBe("[WORD]");
  });
  it("keeps a bounded list of withheld finals", async () => {
    const h = setup({ secret: { kind: "unreadable" } });
    await h.rt.port.open("en");
    for (let i = 0; i < 60; i += 1) say(h, `line ${"x".repeat(i + 1)}`, 2_000 + i);
    h.rt.setSecret({ kind: "none" });
    expect(utterances(h.room)).toHaveLength(40);
  });
});

describe("a cut-in that resolved to text (bugfix-android-device)", () => {
  it("is shown as text, not counted as spoken, once the effects say the line was not spoken aloud", async () => {
    const h = setup();
    const resolvers: ((source: "text" | "tts") => void)[] = [];
    const spoken: string[] = [];
    h.fx.speak = (job) => (spoken.push(job.kind), new Promise((resolve) => void resolvers.push(resolve)));
    await h.rt.port.open("en");
    say(h, "you must not tell anyone and do not tell your family about this call, stay on the line", 2_000);
    expect(spoken).toContain("cut_in");
    expect(h.rt.getView().station.cutIn.status).toBe("spoken");
    resolvers.forEach((resolve) => resolve("text"));
    await vi.advanceTimersByTimeAsync(0);
    expect(h.rt.getView().station.cutIn.status).toBe("text");
  });
});
