import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ENGINE_VERSION } from "@keen/engine";

export const SERVER_NAME = "keen";

// Base server with one diagnostic tool. The real tools (classify_transcript,
// explain_verdict, list_script_families, propose_corpus_sample) come from the
// keen-mcp spec.
export function createServer(): McpServer {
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

  return server;
}
