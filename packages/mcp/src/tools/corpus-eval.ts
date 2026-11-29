// run_corpus_eval: the train or dev metrics of scripts/eval.mjs, from inside Kiro. It uses the
// same simulate, score and aggregate helpers, reads only through the RepoReader and writes
// nothing. Heldout has no code path: the reader refuses it and the tool answers with the
// three-run rule. Results carry script ids and scores, never turn text.
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { initialState, step } from "@keen/engine";
import { z } from "zod";
import { ScriptSchema, describeIssues, type Script } from "../../../../scripts/lib/corpus-schema.mjs";
import { aggregate, scoreScript, simulateScript, type Score } from "../../../../scripts/lib/eval-metrics.mjs";
import { configHash, sha256Hex } from "../config-hash.ts";
import { EVAL_SPLITS, type EvalSplit, type RepoReader, type SplitLine } from "../repo-reader.ts";
import { ok, refuse } from "../result.ts";
import type { ServerDeps } from "../server.ts";
interface Invalid {
  readonly file: string;
  readonly line: number;
  readonly rule: string;
}
interface Parsed {
  readonly scripts: readonly Script[];
  readonly invalid: readonly Invalid[];
}
function parseLine(entry: SplitLine): Script | Invalid {
  let value: unknown;
  try {
    value = JSON.parse(entry.raw);
  } catch {
    return { file: entry.file, line: entry.line, rule: "json" };
  }
  const parsed = ScriptSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  return { file: entry.file, line: entry.line, rule: `schema ${describeIssues(parsed.error).join(", ")}` };
}
function parseAll(lines: readonly SplitLine[]): Parsed {
  const scripts: Script[] = [];
  const invalid: Invalid[] = [];
  for (const entry of lines) {
    const result = parseLine(entry);
    if ("rule" in result) invalid.push(result);
    else scripts.push(result);
  }
  return { scripts, invalid };
}
// The manifest's recorded hash for the split, or null when it cannot be read.
function manifestHash(repo: RepoReader, split: EvalSplit): string | null {
  const text = repo.manifest();
  if (text === null) return null;
  try {
    const found = (JSON.parse(text) as { splits?: Record<string, { sha256?: unknown }> }).splits?.[split]?.sha256;
    return typeof found === "string" ? found : null;
  } catch {
    return null;
  }
}
function rowOf(score: Score): Record<string, unknown> {
  const { id, family, lang, label, warned, lead, falseKeen, falseCutIn, maxStage, maxRisk } = score;
  return { id, family, lang, label, warned, lead, falseKeen, falseCutIn, maxStage, maxRisk };
}
export function runCorpusEval(deps: ServerDeps, split: string): CallToolResult {
  if (!(EVAL_SPLITS as readonly string[]).includes(split)) return refuse("heldout");
  const lines = deps.repo.splitLines(split);
  if (lines === null) return refuse("no_checkout");
  const { scripts, invalid } = parseAll(lines);
  const scores = scripts.map((script) => scoreScript(script, simulateScript(script, { initialState, step })));
  const dataSha256 = sha256Hex(lines.map((l) => l.raw).sort().join("\n"));
  const files = deps.repo.lexiconFiles();
  return ok({
    split,
    scripts: scripts.length,
    manifestMatch: manifestHash(deps.repo, split as EvalSplit) === dataSha256,
    dataSha256,
    configSha256: files === null ? null : configHash(files),
    invalid,
    metrics: aggregate(scores),
    rows: scores.map(rowOf),
  });
}
export function registerCorpusEvalTool(server: McpServer, deps: ServerDeps): void {
  server.registerTool(
    "run_corpus_eval",
    {
      title: "Run corpus evaluation",
      description:
        "Replays the train or dev split through the engine (lexicon only) and returns the metrics of scripts/eval.mjs, per-script scores by id and whether the split hash matches the manifest. No turn text. Heldout is reserved for at most three logged runs of scripts/eval.mjs and is refused here. Reads only; writes nothing.",
      inputSchema: { split: z.string().describe('"train" or "dev".') },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ split }) => runCorpusEval(deps, split),
  );
}
