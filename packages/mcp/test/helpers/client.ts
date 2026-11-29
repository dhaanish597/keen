import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer, type ServerDeps } from "../../src/server.ts";
export async function connectedClient(deps?: ServerDeps): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServer(deps).connect(serverTransport);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(clientTransport);
  return client;
}
export interface ToolOutput {
  readonly isError: boolean;
  readonly text: string;
  readonly data: Record<string, unknown> | undefined;
}
export async function call(client: Client, name: string, args: unknown): Promise<ToolOutput> {
  const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
  const first = (result.content as readonly { type: string; text?: string }[])[0];
  return {
    isError: result.isError === true,
    text: first?.text ?? "",
    data: result.structuredContent as Record<string, unknown> | undefined,
  };
}
