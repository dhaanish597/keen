// analyze_transcript: runs lines through the real engine (lexicon only) and returns the
// per-line trace and the final verdict. A developer tool for agents that test the engine on
// synthetic text; it has no user, no UI and no deployment (D3 rejects a post-call checker).
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ENGINE_VERSION, LangSchema } from "@keen/engine";
import type { Lang } from "@keen/engine";
import { z } from "zod";
import { configHash } from "../config-hash.ts";
import { ok, refuse } from "../result.ts";
import { REPLAY, lineText, replayLines, type InLine } from "../replay.ts";
import type { ServerDeps } from "../server.ts";
const LineSchema = z.union([
  z.string(),
  z.object({ speaker: z.enum(["caller", "user"]).optional(), text: z.string() }),
]);
export const analyzeInput = {
  lines: z.array(LineSchema).describe("Transcript lines, 1 to 200, each 1 to 500 characters, 50,000 in all."),
  lang: LangSchema.describe("Language of the lines: en, hi or ta."),
};
// "invalid" for no lines or an empty line, "too_long" for any limit crossed, else null.
function limitProblem(lines: readonly InLine[]): "invalid" | "too_long" | null {
  const texts = lines.map(lineText);
  if (texts.length === 0 || texts.some((t) => t.length === 0)) return "invalid";
  const total = texts.reduce((sum, t) => sum + t.length, 0);
  const tooLong = texts.length > REPLAY.maxLines || texts.some((t) => t.length > REPLAY.maxLineChars);
  return tooLong || total > REPLAY.maxTotalChars ? "too_long" : null;
}
export function runAnalyze(deps: ServerDeps, args: { lines: readonly InLine[]; lang: Lang }): CallToolResult {
  const problem = limitProblem(args.lines);
  if (problem !== null) return refuse(problem);
  const { redacted, trace, verdict } = replayLines(args.lines, args.lang);
  const files = deps.repo.lexiconFiles();
  return ok({
    engineVersion: ENGINE_VERSION,
    configSha256: files === null ? null : configHash(files),
    lang: args.lang,
    redacted,
    trace,
    verdict,
    provider: "lexicon",
    degraded: true,
  });
}
export function registerAnalyzeTool(server: McpServer, deps: ServerDeps): void {
  server.registerTool(
    "analyze_transcript",
    {
      title: "Analyze transcript",
      description:
        "Runs lines through the real Keen engine (lexicon only, no model call) and returns the redacted lines, a per-line trace of stage, risk and events, and the final verdict with evidence and explanation keys. Synthetic or already redacted text only. Deterministic, offline, writes nothing.",
      inputSchema: analyzeInput,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => runAnalyze(deps, args),
  );
}
