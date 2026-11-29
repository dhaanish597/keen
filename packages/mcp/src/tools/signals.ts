// list_signal_types: the closed signal enum with stage, keys, phrase counts and review marks,
// read from the bundled lexicon. No file access at run time.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { EXPLANATION_KEYS, LANGUAGE_LISTS, SIGNAL_TYPES, STAGE_OF } from "@keen/engine";
import type { ExplanationKey, SignalType } from "@keen/engine";
import { LEXICON_FILES } from "../bundled.ts";
import { ok } from "../result.ts";
export function explanationKeyOf(type: SignalType): ExplanationKey {
  const key = type === "LEGIT_MARKER" ? "explain.legit" : `explain.signal.${type.toLowerCase()}`;
  const found = EXPLANATION_KEYS.find((k) => k === key);
  if (found === undefined) throw new RangeError("no explanation key for a signal type");
  return found;
}
export function stageLabelKeyOf(type: SignalType): string | null {
  const stage = STAGE_OF[type];
  return stage === 0 ? null : `stage.${stage}.plain`;
}
export function signalRows(): readonly Record<string, unknown>[] {
  return SIGNAL_TYPES.map((type) => {
    const file = LEXICON_FILES[type];
    return {
      type,
      stage: STAGE_OF[type],
      stageLabelKey: stageLabelKeyOf(type),
      explanationKey: explanationKeyOf(type),
      version: file.version,
      phraseCounts: Object.fromEntries(LANGUAGE_LISTS.map((list) => [list, file.phrases[list].length])),
      review: file.review ?? {},
    };
  });
}
export function registerSignalsTool(server: McpServer): void {
  server.registerTool(
    "list_signal_types",
    {
      title: "List signal types",
      description:
        "Lists the 11 closed signal types with the stage each raises, its label and explanation keys, the lexicon version, phrase counts per language list and review marks. Offline, deterministic, reads no file.",
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => ok({ signals: signalRows() }),
  );
}
