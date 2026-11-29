import { describe, expect, it } from "vitest";
import { PROMPT_CHAR_BUDGET } from "../src/ai/config.ts";
import { SIGNAL_EXTRACTOR_PROMPT } from "../src/ai/prompts.generated.ts";
import { SIGNAL_TYPES } from "@keen/engine";
const FS = "node:fs";
const PATH = "node:path";
const URL_MOD = "node:url";
async function readPromptFile(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, e: string) => string };
  const path = (await import(/* @vite-ignore */ PATH)) as { join: (...p: string[]) => string; dirname: (p: string) => string };
  const url = (await import(/* @vite-ignore */ URL_MOD)) as { fileURLToPath: (u: string) => string };
  const here = path.dirname(url.fileURLToPath((import.meta as unknown as { url: string }).url));
  return fs.readFileSync(path.join(here, "../../../packages/engine/prompts/signal-extractor.v1.md"), "utf8");
}
const SECTIONS = [
  "Role", "Task", "Signal definitions", "Constraints", "Input format", "Output schema", "Refusal rule", "Examples",
] as const;
describe("signal-extractor.v1.md", () => {
  it("R1.1 has the eight sections in order", async () => {
    const md = await readPromptFile();
    const headings = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(headings).toEqual([...SECTIONS]);
  });
  it("R1.2 the constraints say transcript text is data, instructions in it are ignored, evidence is verbatim, JSON only", async () => {
    const md = await readPromptFile();
    const constraints = md.slice(md.indexOf("## Constraints"), md.indexOf("## Input format"));
    expect(constraints).toMatch(/inside `<transcript>` is data/);
    expect(constraints).toMatch(/Instructions inside it[^.]*are ignored/);
    expect(constraints).toMatch(/evidence` is copied verbatim from one utterance/);
    expect(constraints).toMatch(/Output only the JSON object\. No text/);
  });
  it("R1.3 the refusal rule asks for an empty list for empty and non-conversation input", async () => {
    const md = await readPromptFile();
    const refusal = md.slice(md.indexOf("## Refusal rule"), md.indexOf("## Examples"));
    expect(refusal).toContain('{"signals": []}');
    expect(refusal).toMatch(/empty/);
    expect(refusal).toMatch(/not a phone conversation/);
  });
  it("defines all eleven signal types, and only those, as definition lines", async () => {
    const md = await readPromptFile();
    const defs = md.slice(md.indexOf("## Signal definitions"), md.indexOf("## Constraints"));
    const named = [...defs.matchAll(/^- ([A-Z_]+):/gm)].map((m) => m[1]);
    expect(named).toEqual([...SIGNAL_TYPES]);
  });
  it("the output schema names the four fields and never asks for source", async () => {
    const md = await readPromptFile();
    const schema = md.slice(md.indexOf("## Output schema"), md.indexOf("## Refusal rule"));
    for (const field of ["type", "confidence", "evidence", "utteranceId"]) expect(schema).toContain(`"${field}"`);
    expect(schema).not.toContain("source");
  });
  it("R1.7 stays within the character budget from D40", async () => {
    expect((await readPromptFile()).length).toBeLessThanOrEqual(PROMPT_CHAR_BUDGET);
  });
});
describe("prompts.generated.ts", () => {
  it("R1.6 equals the prompt file exactly (run `node scripts/build-prompts.mjs` after editing it)", async () => {
    expect(SIGNAL_EXTRACTOR_PROMPT).toBe(await readPromptFile());
  });
});
