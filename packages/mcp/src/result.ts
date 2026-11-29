// Tool results. Refusals are fixed sentences: nothing a caller sent is ever echoed, so an
// error can never carry unredacted text.
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
export const REFUSALS = {
  heldout:
    "Only the train and dev splits are available here. Heldout is reserved for at most three logged runs of scripts/eval.mjs.",
  no_checkout: "This tool needs a Keen checkout.",
  too_long: "That input is longer than this tool accepts: 200 lines, 50,000 characters in all.",
  invalid: "Those arguments did not look right for this tool.",
} as const;
export type RefusalKey = keyof typeof REFUSALS;
export function ok<T extends Record<string, unknown>>(data: T): CallToolResult {
  return { structuredContent: data, content: [{ type: "text", text: JSON.stringify(data) }] };
}
export function refuse(key: RefusalKey): CallToolResult {
  return { isError: true, content: [{ type: "text", text: REFUSALS[key] }] };
}
