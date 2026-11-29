// Registers the three keen:// resources. Reads are deterministic and touch no file.
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { SIGNAL_TYPES } from "@keen/engine";
import { isSignalType, lexiconBody, lexiconTypeBody, signalsBody } from "./summaries.ts";
const MIME = "application/json";
function contents(uri: URL, body: Record<string, unknown>): { contents: { uri: string; mimeType: string; text: string }[] } {
  return { contents: [{ uri: uri.href, mimeType: MIME, text: JSON.stringify(body) }] };
}
export function registerResources(server: McpServer): void {
  server.registerResource(
    "signals",
    "keen://signals",
    { title: "Signal enum", description: "The closed signal enum with stage, label key, explanation key and stage-5 flag.", mimeType: MIME },
    async (uri) => contents(uri, signalsBody()),
  );
  server.registerResource(
    "lexicon",
    "keen://lexicon",
    { title: "Lexicon summary", description: "Per type: version, phrase counts per list, review marks, train sources.", mimeType: MIME },
    async (uri) => contents(uri, lexiconBody()),
  );
  const template = new ResourceTemplate("keen://lexicon/{type}", {
    list: async () => ({
      resources: SIGNAL_TYPES.map((type) => ({ uri: `keen://lexicon/${type}`, name: `lexicon-${type}`, mimeType: MIME })),
    }),
  });
  server.registerResource(
    "lexicon-type",
    template,
    { title: "Lexicon of one type", description: "One signal type's summary and its phrases.", mimeType: MIME },
    async (uri, variables) => {
      const type = Array.isArray(variables.type) ? variables.type[0] : variables.type;
      if (type === undefined || !isSignalType(type)) throw new McpError(ErrorCode.InvalidParams, "Resource not found");
      return contents(uri, lexiconTypeBody(type));
    },
  );
}
