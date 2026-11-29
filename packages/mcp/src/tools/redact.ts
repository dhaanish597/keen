// redact_text: the engine's redaction over text or lines, with a count per token type.
// A line form goes through redactWindow, so a number split across lines is still caught.
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { redact, redactWindow } from "@keen/engine";
import { z } from "zod";
import { LIMITS } from "../limits.ts";
import { ok, refuse } from "../result.ts";
export const TOKEN_TYPES = ["NUM", "CARD", "UPI", "EMAIL", "PAN", "IFSC"] as const;
export type TokenCounts = Readonly<Record<(typeof TOKEN_TYPES)[number], number>>;
export const redactInput = {
  text: z.string().optional().describe("One piece of text. Give either text or lines."),
  lines: z.array(z.string()).optional().describe("Transcript lines, up to 200. Give either text or lines."),
};
function countTokens(text: string): TokenCounts {
  const counts = Object.fromEntries(TOKEN_TYPES.map((t) => [t, text.split(`[${t}]`).length - 1]));
  return counts as unknown as TokenCounts;
}
// Tokens the redaction added: the output count minus any that the input already held.
function addedTokens(input: string, output: string): TokenCounts {
  const before = countTokens(input);
  const after = countTokens(output);
  const diff = Object.fromEntries(TOKEN_TYPES.map((t) => [t, Math.max(0, after[t] - before[t])]));
  return diff as unknown as TokenCounts;
}
export function runRedact(args: { text?: string | undefined; lines?: readonly string[] | undefined }): CallToolResult {
  const { text, lines } = args;
  if ((text === undefined) === (lines === undefined)) return refuse("invalid");
  if (text !== undefined) {
    if (text.length > LIMITS.maxTotalChars) return refuse("too_long");
    const redacted = redact(text);
    return ok({ redacted, tokens: addedTokens(text, redacted) });
  }
  const given = lines ?? [];
  if (given.length === 0) return refuse("invalid");
  const total = given.reduce((sum, line) => sum + line.length, 0);
  if (given.length > LIMITS.maxLines || total > LIMITS.maxTotalChars) return refuse("too_long");
  const redacted = redactWindow(given);
  return ok({ redacted, tokens: addedTokens(given.join("\n"), redacted.join("\n")) });
}
export function registerRedactTool(server: McpServer): void {
  server.registerTool(
    "redact_text",
    {
      title: "Redact text",
      description:
        "Runs the Keen redaction over text or lines (digit runs, cards, UPI IDs, emails, PAN, IFSC) and counts the tokens added. Use it to check that a draft script holds no identifiers. Synthetic or already redacted text only. Deterministic, offline, writes nothing.",
      inputSchema: redactInput,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => runRedact(args),
  );
}
