// explain_stage: what a stage means, in the three UI languages, and which events fire at it.
// Reads the bundled thresholds and the engine's locale files; no run-time file access.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ENGINE_CONFIG, SIGNAL_TYPES, STAGE_OF } from "@keen/engine";
import type { Lang, Stage } from "@keen/engine";
import { z } from "zod";
import en from "@keen/engine/locales/en.json" with { type: "json" };
import hi from "@keen/engine/locales/hi.json" with { type: "json" };
import ta from "@keen/engine/locales/ta.json" with { type: "json" };
import pending from "@keen/engine/locales/pending.json" with { type: "json" };
import { ok } from "../result.ts";
const LOCALES: Readonly<Record<Lang, Readonly<Record<string, string>>>> = { en, hi, ta };
const LANGS: readonly Lang[] = ["en", "hi", "ta"];
function plainLabels(stage: Stage): Record<string, unknown> | null {
  if (stage === 0) return null;
  const key = `stage.${stage}.plain`;
  const text = (lang: Lang): string => LOCALES[lang][key] ?? "";
  const marked = new Set<string>(pending);
  return { en: text("en"), hi: text("hi"), ta: text("ta"), pending: LANGS.filter((l) => marked.has(`${l}.${key}`)) };
}
export function explainStage(stage: Stage): Record<string, unknown> {
  const { thresholds } = ENGINE_CONFIG.weights;
  const firesCutIn = stage >= thresholds.cutIn.stage;
  return {
    stage,
    plain: plainLabels(stage),
    raisedBy: SIGNAL_TYPES.filter((type) => STAGE_OF[type] === stage && stage > 0),
    fires: { cutIn: firesCutIn, taar: firesCutIn, keen: stage >= thresholds.keen.stage },
    thresholds,
    note: "fires says what the stage alone triggers; a risk at or above the threshold also fires the event.",
  };
}
export function registerExplainStageTool(server: McpServer): void {
  server.registerTool(
    "explain_stage",
    {
      title: "Explain stage",
      description:
        "Explains one possession-meter stage (0 to 5): its plain label in en, hi and ta with the pending languages, the signal types that raise it, whether the cut-in, taar and keen fire at it, and the thresholds. Offline, deterministic.",
      inputSchema: { stage: z.number().int().min(0).max(5).describe("Stage 0 to 5.") },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ stage }) => ok(explainStage(stage as Stage)),
  );
}
