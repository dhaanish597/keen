// The demo calls Replay plays (replay-graveyard 2.4). They come from packages/corpus/demo/demo.jsonl,
// written for Replay and checked in CI by `pnpm validate-demo`. This module reads nothing from the
// evaluation folders of the corpus (requirement 1.4).
import { DemoScriptSchema, type DemoScript } from "@keen/engine";
import { defaultShowPending } from "../i18n/bundle.ts";

/** Opens first on the page: the digital-arrest call in English. */
export const DEFAULT_SCRIPT_ID = "demo-digital_arrest-en-01";

export type ParsedScripts = Readonly<{ scripts: readonly DemoScript[]; /** 1-based numbers of lines that failed. */ errors: readonly number[] }>;

/** One script per line. A bad line is reported by number, never by its text. */
export function parseDemoScripts(jsonl: string): ParsedScripts {
  const scripts: DemoScript[] = [];
  const errors: number[] = [];
  jsonl.split("\n").forEach((line, index) => {
    if (line.trim() === "") return;
    try {
      const parsed = DemoScriptSchema.safeParse(JSON.parse(line));
      if (parsed.success) scripts.push(parsed.data);
      else errors.push(index + 1);
    } catch {
      errors.push(index + 1);
    }
  });
  return { scripts, errors };
}

/** A demo build ships only scripts a fluent speaker has reviewed; the default script comes first. */
export function shippedScripts(scripts: readonly DemoScript[], options: Readonly<{ showPending: boolean }>): readonly DemoScript[] {
  const kept = scripts.filter((script) => options.showPending || script.review === "done");
  return [...kept.filter((s) => s.id === DEFAULT_SCRIPT_ID), ...kept.filter((s) => s.id !== DEFAULT_SCRIPT_ID)];
}

const FILES = import.meta.glob<string>("../../../../packages/corpus/demo/demo.jsonl", { eager: true, query: "?raw", import: "default" });

export const DEMO_SCRIPTS: ParsedScripts = parseDemoScripts(Object.values(FILES).join("\n"));

/** The scripts the page lists in this build. */
export const listScripts = (): readonly DemoScript[] => shippedScripts(DEMO_SCRIPTS.scripts, { showPending: defaultShowPending() });
