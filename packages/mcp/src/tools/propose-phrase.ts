// propose_lexicon_phrase: checks a phrase against the lexicon rules and, when it passes,
// returns a diff for the owner to review. It never writes. It measures impact on train only
// (D41), and never echoes a rejected phrase or the free-text rationale.
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { LANGUAGE_LISTS, LexiconFileSchema, SIGNAL_TYPES, compileConfig, redact, tokenize } from "@keen/engine";
import type { LanguageList, LexiconFile, SignalType } from "@keen/engine";
import { z } from "zod";
import { ScriptSchema, type Script } from "../../../../scripts/lib/corpus-schema.mjs";
import { unifiedDiff } from "../diff.ts";
import { existingKeys, loadLexiconSet, type LexiconSet } from "../lexicon-set.ts";
import { phraseIssues, type Issue } from "../phrase-checks.ts";
import type { RepoReader } from "../repo-reader.ts";
import { ok, refuse } from "../result.ts";
import type { ServerDeps } from "../server.ts";
import { trainImpact, type TrainImpact } from "../train-impact.ts";
export const HONESTY_NOTE =
  "The lexicon was frozen before the first dev run (D41). A phrase added now must be logged in docs/DECISIONS.md, and dev numbers after it are no longer a clean check.";
export const proposeInput = {
  type: z.enum(SIGNAL_TYPES).describe("The signal type the phrase belongs to."),
  list: z.enum(LANGUAGE_LISTS).describe("The language list: en, hi, ta, hinglish or tanglish."),
  phrase: z.string().describe("The phrase, up to 120 characters and 12 tokens."),
  rationale: z.string().optional().describe("Why, in your own words. Not stored or echoed."),
};
export interface ProposeArgs {
  readonly type: SignalType;
  readonly list: LanguageList;
  readonly phrase: string;
  readonly rationale?: string | undefined;
}
const SOURCE_ID = LexiconFileSchema.shape.sources.element;
function trainScripts(repo: RepoReader): readonly Script[] {
  const parsed = (repo.splitLines("train") ?? []).map((entry) => {
    try {
      return ScriptSchema.safeParse(JSON.parse(entry.raw));
    } catch {
      return null;
    }
  });
  return parsed.flatMap((p) => (p !== null && p.success ? [p.data] : []));
}
function nextFile(file: LexiconFile, args: ProposeArgs, phrase: string, impact: TrainImpact | null): LexiconFile {
  const found = impact === null ? [] : [...impact.scam.scripts, ...impact.benign.scripts].filter((id) => SOURCE_ID.safeParse(id).success);
  const added = found.filter((id) => !file.sources.includes(id));
  const needsHand = found.length === 0 && !file.sources.includes("hand");
  const review = args.list === "en" ? file.review : { ...file.review, [args.list]: "pending" as const };
  return {
    type: file.type,
    version: file.version + 1,
    sources: [...file.sources, ...(needsHand ? ["hand"] : added)],
    ...(review === undefined ? {} : { review }),
    phrases: { ...file.phrases, [args.list]: [...file.phrases[args.list], phrase] },
  };
}
function compiles(set: LexiconSet, next: LexiconFile): boolean {
  try {
    compileConfig({ ...set.raw, lexicon: { ...set.raw.lexicon, [next.type]: next } }, { redact });
    return true;
  } catch (error) {
    console.error("propose_lexicon_phrase: config check failed:", error instanceof Error ? error.name : "error");
    return false;
  }
}
function result(accepted: boolean, issues: readonly Issue[], diff: string, type: SignalType, impact: TrainImpact | null): CallToolResult {
  return ok({ accepted, issues, diff, file: `packages/engine/lexicon/${type}.json`, trainImpact: impact, honestyNote: HONESTY_NOTE });
}
export function runPropose(deps: ServerDeps, args: ProposeArgs): CallToolResult {
  const set = loadLexiconSet(deps.repo);
  if (typeof set === "string") return refuse(set);
  const phrase = args.phrase.trim();
  const tokens = tokenize(phrase, set.variants).map((t) => t.norm);
  const impact = tokens.length === 0 ? null : trainImpact(tokens, trainScripts(deps.repo), set.variants);
  const issues = [...phraseIssues({ phrase, type: args.type, tokens, existingKeys: existingKeys(set) })];
  const next = issues.length === 0 ? nextFile(set.files[args.type], args, phrase, impact) : null;
  if (next !== null && (!LexiconFileSchema.safeParse(next).success || !compiles(set, next))) issues.push("config_error");
  if (next === null || issues.length > 0) return result(false, issues, "", args.type, impact);
  const diff = unifiedDiff(set.texts[args.type], `${JSON.stringify(next, null, 2)}\n`, `packages/engine/lexicon/${args.type}.json`);
  return result(true, [], diff, args.type, impact);
}
export function registerProposePhraseTool(server: McpServer, deps: ServerDeps): void {
  server.registerTool(
    "propose_lexicon_phrase",
    {
      title: "Propose lexicon phrase",
      description:
        "Checks a candidate lexicon phrase (length, tokens, digit runs, redaction, duplicates, one-word stage-5 phrases, compile) and, if it passes, returns a unified diff of packages/engine/lexicon/<TYPE>.json for the owner to review, with the number of train turns it would match. Never writes a file. Train only, never dev. Offline.",
      inputSchema: proposeInput,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => runPropose(deps, args),
  );
}
