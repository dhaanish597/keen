import { SIGNAL_TYPES, redact } from "@keen/engine";
import { describe, expect, it } from "vitest";
import { PROMPT_CHAR_BUDGET } from "../src/ai/config.ts";
import { parseModelOutput } from "../src/ai/engine-ai.ts";
import { SIGNAL_EXTRACTOR_PROMPT } from "../src/ai/prompts.generated.ts";
// Reads only data/train/. The split is a partition, so an example taken from train cannot also be
// in dev or heldout (requirement 1.5), and this test never opens heldout.
const FS = "node:fs";
const PATH = "node:path";
const URL_MOD = "node:url";
type Turn = { text: string };
type Script = { id: string; lang: string; turns: Turn[] };
async function readTrainScripts(): Promise<ReadonlyMap<string, Script>> {
  const fs = (await import(/* @vite-ignore */ FS)) as { readdirSync: (p: string) => string[]; readFileSync: (p: string, e: string) => string };
  const path = (await import(/* @vite-ignore */ PATH)) as { join: (...p: string[]) => string; dirname: (p: string) => string };
  const url = (await import(/* @vite-ignore */ URL_MOD)) as { fileURLToPath: (u: string) => string };
  const dir = path.join(path.dirname(url.fileURLToPath((import.meta as unknown as { url: string }).url)), "../../../packages/corpus/data/train");
  const scripts = new Map<string, Script>();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl"))) {
    for (const line of fs.readFileSync(path.join(dir, file), "utf8").split("\n").filter(Boolean)) {
      const script = JSON.parse(line) as Script;
      scripts.set(script.id, script);
    }
  }
  return scripts;
}
type Example = { scriptId: string; lang: string; lines: { id: string; text: string }[]; output: string };
function parseExamples(prompt: string): Example[] {
  const section = prompt.slice(prompt.indexOf("\n## Examples"));
  const blocks = section.split(/\n### Example \d+ \(script ([^)]+)\)\n/).slice(1);
  const examples: Example[] = [];
  for (let i = 0; i < blocks.length; i += 2) {
    const body = blocks[i + 1] ?? "";
    const lang = /<transcript lang="(\w+)">/.exec(body)?.[1] ?? "";
    const inner = body.slice(body.indexOf("\n", body.indexOf("<transcript")) + 1, body.indexOf("</transcript>"));
    const lines = inner.split("\n").filter(Boolean).map((l) => {
      const m = /^\[([^\]]+)\] (.*)$/.exec(l);
      return { id: m?.[1] ?? "", text: m?.[2] ?? "" };
    });
    examples.push({ scriptId: blocks[i] ?? "", lang, lines, output: body.slice(body.indexOf("Output:\n") + 8).trim() });
  }
  return examples;
}
describe("few-shot examples", () => {
  const examples = parseExamples(SIGNAL_EXTRACTOR_PROMPT);
  it("R1.4 holds exactly three examples: English, Hindi or Hinglish, Tamil or Tanglish", () => {
    expect(examples.map((e) => e.lang)).toEqual(["en", "hi", "ta"]);
    for (const e of examples) expect(e.lines.length).toBeGreaterThan(0);
  });
  it("R1.4 every cited script ID exists in data/train/, in the same language", async () => {
    const train = await readTrainScripts();
    for (const e of examples) {
      expect(train.has(e.scriptId), e.scriptId).toBe(true);
      expect(train.get(e.scriptId)?.lang).toBe(e.lang);
    }
  });
  it("R1.4 each example line is redact() of the turn its id names, in that script", async () => {
    const train = await readTrainScripts();
    for (const e of examples) {
      const script = train.get(e.scriptId);
      for (const line of e.lines) {
        const turn = script?.turns[Number(line.id.replace(/^u/, ""))];
        expect(turn, `${e.scriptId} ${line.id}`).toBeDefined();
        expect(line.text).toBe(redact(turn?.text ?? ""));
      }
    }
  });
  it("each example answer parses, uses closed types, and quotes its own line verbatim", () => {
    for (const e of examples) {
      const parsed = parseModelOutput(e.output);
      expect(parsed.ok, e.scriptId).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.signals.length).toBeGreaterThan(0);
      expect(parsed.droppedUnknown + parsed.droppedInvalid).toBe(0);
      for (const s of parsed.signals) {
        expect(SIGNAL_TYPES).toContain(s.type);
        expect(e.lines.find((l) => l.id === s.utteranceId)?.text.includes(s.evidence), `${e.scriptId} ${s.evidence}`).toBe(true);
      }
    }
  });
  it("the example answers use compact JSON in the output schema, with no source field", () => {
    for (const e of examples) {
      expect(e.output).not.toContain("source");
      expect(() => JSON.parse(e.output)).not.toThrow();
    }
  });
  it("R1.7 the whole prompt, examples included, stays within the character budget", () => {
    expect(SIGNAL_EXTRACTOR_PROMPT.length).toBeLessThanOrEqual(PROMPT_CHAR_BUDGET);
  });
});
