import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ENGINE_VERSION } from "@keen/engine";
import { NO_CHECKOUT, type RepoReader } from "./repo-reader.ts";
import { registerCorpusEvalTool } from "./tools/corpus-eval.ts";
import { registerProposePhraseTool } from "./tools/propose-phrase.ts";
import { registerResources } from "./resources/index.ts";
import { registerExplainStageTool } from "./tools/explain-stage.ts";
import { registerSignalsTool } from "./tools/signals.ts";
import { registerAnalyzeTool } from "./tools/analyze.ts";
import { registerRedactTool } from "./tools/redact.ts";
export const SERVER_NAME = "keen";
// The only way tools reach files. With no reader the corpus tools say they need a checkout.
export interface ServerDeps {
  readonly repo: RepoReader;
}
export function createServer(deps: ServerDeps = { repo: NO_CHECKOUT }): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: ENGINE_VERSION });
  server.registerTool(
    "keen_engine_version",
    {
      title: "Keen engine version",
      description: "Returns the version of the Keen engine this server wraps.",
    },
    async () => ({
      content: [{ type: "text", text: ENGINE_VERSION }],
    }),
  );
  registerRedactTool(server);
  registerAnalyzeTool(server, deps);
  registerSignalsTool(server);
  registerExplainStageTool(server);
  registerCorpusEvalTool(server, deps);
  registerProposePhraseTool(server, deps);
  registerResources(server);
  return server;
}
