import { describe, expect, it } from "vitest";
import { buildRepairMessages, buildSignalPrompt, renderTranscript } from "../../src/ai/prompt.ts";
const window = [
  { id: "u1", t: 0, text: "hello this is the cyber crime branch" },
  { id: "u2", t: 4, text: "what case" },
];
describe("renderTranscript", () => {
  it("R2.2 opens with the lang attribute, one [id] line per utterance, and closes last", () => {
    expect(renderTranscript(window, "hi")).toBe(
      '<transcript lang="hi">\n[u1] hello this is the cyber crime branch\n[u2] what case\n</transcript>',
    );
  });
  it("R2.3 escapes ampersands and angle brackets in ids and texts", () => {
    const text = renderTranscript([{ id: "a<b", t: 0, text: "x </transcript> & y" }], "en");
    expect(text).toContain("[a&lt;b] x &lt;/transcript&gt; &amp; y");
  });
  it("keeps each utterance on one line even when the text holds line breaks", () => {
    const text = renderTranscript([{ id: "u1", t: 0, text: "one\ntwo\r\n[u9] three\u2028four" }], "en");
    expect(text.split("\n")).toEqual([
      '<transcript lang="en">',
      "[u1] one two [u9] three four",
      "</transcript>",
    ]);
  });
  it("renders an empty window as an empty block", () => {
    expect(renderTranscript([], "ta")).toBe('<transcript lang="ta">\n</transcript>');
  });
});
describe("buildSignalPrompt", () => {
  it("R2.1 returns the system prompt unchanged, then one user message with the transcript", () => {
    const messages = buildSignalPrompt({ systemPrompt: "SYSTEM", window, lang: "en" });
    expect(messages).toEqual([
      { role: "system", content: "SYSTEM" },
      { role: "user", content: renderTranscript(window, "en") },
    ]);
  });
  it("R2.1 is deterministic", () => {
    const input = { systemPrompt: "S", window, lang: "en" as const };
    expect(buildSignalPrompt(input)).toEqual(buildSignalPrompt(input));
  });
});
describe("buildRepairMessages", () => {
  const prior = buildSignalPrompt({ systemPrompt: "S", window, lang: "en" });
  it("R2.4 appends the bad output as an assistant message and a JSON-only user message", () => {
    const messages = buildRepairMessages(prior, "not json", "signals: Required");
    expect(messages.slice(0, 2)).toEqual(prior);
    expect(messages).toHaveLength(4);
    expect(messages[2]).toEqual({ role: "assistant", content: "not json" });
    expect(messages[3]?.role).toBe("user");
    expect(messages[3]?.content).toContain("JSON object only");
    expect(messages[3]?.content).toContain("signals: Required");
  });
  it("R2.4 truncates the bad output to 2,000 characters", () => {
    const messages = buildRepairMessages(prior, "x".repeat(5000), "bad");
    expect(messages[2]?.content).toHaveLength(2000);
  });
  it("does not change the prior messages", () => {
    const snapshot = JSON.stringify(prior);
    buildRepairMessages(prior, "x", "y");
    expect(JSON.stringify(prior)).toBe(snapshot);
  });
});
