import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEMO_SCRIPTS, DEFAULT_SCRIPT_ID, parseDemoScripts, shippedScripts } from "./scripts.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const turn = (speaker: "caller" | "user", t: number) => ({ speaker, text: `line ${t}`, t });
const line = (over: Record<string, unknown> = {}): string =>
  JSON.stringify({
    id: "demo-digital_arrest-en-01", family: "digital_arrest", lang: "en", script: "latin", label: "scam",
    turns: [0, 5, 10, 15, 20, 25].map((t) => turn(t % 10 === 0 ? "caller" : "user", t)),
    stage_marks: [{ turn: 0, stage: 1 }], money_turn: null, review: "done",
    demo: { titleKey: "replay.script.digital_arrest_en", expected: { maxStage: 5, cutIn: true, keen: true } }, ...over,
  });

describe("parseDemoScripts", () => {
  it("parses valid lines with DemoScriptSchema and ignores blank lines", () => {
    const out = parseDemoScripts(`${line()}\n\n${line({ id: "demo-bank_kyc-hi-01", family: "bank_kyc", lang: "hi" })}\n`);
    expect(out.errors).toEqual([]);
    expect(out.scripts.map((s) => s.id)).toEqual(["demo-digital_arrest-en-01", "demo-bank_kyc-hi-01"]);
  });
  it("reports a bad line by its number and never by its text", () => {
    const out = parseDemoScripts(`${line()}\n{"id":"nope"}\nnot json at all`);
    expect(out.scripts).toHaveLength(1);
    expect(out.errors).toEqual([2, 3]);
  });
});

describe("shippedScripts", () => {
  const all = parseDemoScripts([line(), line({ id: "demo-bank_kyc-hi-01", family: "bank_kyc", lang: "hi", review: "pending" })].join("\n")).scripts;
  it("drops a pending script in a demo build and keeps it elsewhere", () => {
    expect(shippedScripts(all, { showPending: false }).map((s) => s.id)).toEqual(["demo-digital_arrest-en-01"]);
    expect(shippedScripts(all, { showPending: true })).toHaveLength(2);
  });
  it("puts the default script first", () => {
    const reversed = [...all].reverse();
    expect(shippedScripts(reversed, { showPending: true })[0]?.id).toBe(DEFAULT_SCRIPT_ID);
  });
});

describe("the shipped file", () => {
  it("holds four valid demo scripts, the default one done", () => {
    expect(DEMO_SCRIPTS.errors).toEqual([]);
    expect(DEMO_SCRIPTS.scripts).toHaveLength(4);
    expect(DEMO_SCRIPTS.scripts.find((s) => s.id === DEFAULT_SCRIPT_ID)?.review).toBe("done");
  });
});

describe("Replay reads no evaluation data (requirement 1.4)", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? files(join(dir, entry.name)) : /\.(ts|tsx)$/.test(entry.name) ? [join(dir, entry.name)] : [],
    );
  it("has no import, glob or path that points into packages/corpus/data", () => {
    const offenders = files(HERE)
      .filter((file) => !file.endsWith("scripts.test.ts"))
      .filter((file) => /corpus\/data|corpus\\data/.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
