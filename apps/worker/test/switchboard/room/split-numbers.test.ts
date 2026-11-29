// M4 (bugfix-room-wipe-and-split-numbers): the room redacts each utterance against the transcript
// tail, as /api/analyze does, so a number split across utterances never reaches a séance or storage
// even when the station's hold-back is bypassed.
import { redactWindow } from "@keen/engine";
import { describe, expect, it } from "vitest";
import fc from "../../../../../packages/engine/node_modules/fast-check";
import { splitWindow } from "../../../../../packages/engine/test/redaction/arbitraries.ts";
import { Harness, se, sends, sock, utter } from "./helpers.ts";
// The worker has no fast-check dependency of its own: it uses the engine's copy, which TypeScript
// sees as a second declaration, so the sampler is typed by hand.
const sample = fc.sample as (arb: unknown, options: { numRuns: number; seed: number }) => (readonly string[])[];
const GID = se(1).gid;
const TAIL = 5;
function room(): Harness {
  const h = new Harness();
  h.init([se(1)]);
  h.connect(sock("st1", "station"));
  h.connect(sock("g1", "guardian", GID));
  return h;
}
/** Plays the texts as consecutive station utterances; returns what the séance was sent. */
function play(h: Harness, texts: readonly string[]): string[] {
  return texts.map((text, i) => {
    const out = sends(h.send("st1", utter(`u${i}`, text, i)), { gid: GID }).find((m) => (m as { type: string }).type === "utterance");
    return (out as { text: string }).text;
  });
}
describe("a number split across utterances (M4 · safety-privacy Data 1)", () => {
  it("regression: 98765 then 43210 reaches neither the séance nor storage", () => {
    const h = room();
    const sent = play(h, ["my account is 98765", "43210 and then"]);
    expect(sent[1]).toBe("[NUM] and then");
    expect(sent.join(" ")).not.toContain("43210");
    expect(h.state?.transcript.map((t) => t.text)).toEqual(["my account is [NUM]", "[NUM] and then"]);
  });
  it("a guardian who connects later reads the redacted lines in the snapshot", () => {
    const h = room();
    play(h, ["code 12345", "6789 thanks"]);
    const late = h.connect(sock("g2", "guardian", GID));
    const snap = sends(late, { socket: "g2" }).find((m) => (m as { type: string }).type === "snapshot") as { utterances: { text: string }[] };
    expect(snap.utterances.map((u) => u.text).join(" ")).not.toMatch(/\d{4}/);
  });
  it("text with no number across a boundary is unchanged (P13, P24)", () => {
    const h = room();
    expect(play(h, ["hello there", "call me back in 5 minutes", "ok"])).toEqual(["hello there", "call me back in 5 minutes", "ok"]);
  });
  it("P24b · each séance-bound line and each stored line is a fixed point of window redaction against the lines before it", () => {
    const windows = sample(splitWindow, { numRuns: 300, seed: 20261129 });
    for (const [n, texts] of windows.entries()) {
      const h = room();
      const sent = play(h, texts);
      sent.forEach((line, i) => {
        const against = [...sent.slice(Math.max(0, i - TAIL), i), line];
        expect(redactWindow(against).at(-1), `window ${n} line ${i}: ${JSON.stringify(texts)}`).toBe(line);
      });
      const stored = (h.state?.transcript ?? []).map((t) => t.text);
      expect(redactWindow(stored), `window ${n} stored: ${JSON.stringify(texts)}`).toEqual(stored);
    }
  });
});
