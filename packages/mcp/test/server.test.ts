import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ENGINE_VERSION } from "@keen/engine";
import { createServer } from "../src/server.ts";

async function connectedClient(): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverTransport);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(clientTransport);
  return client;
}

describe("keen-mcp base server", () => {
  it("lists the diagnostic tool", async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain("keen_engine_version");
  });

  it("returns the engine version", async () => {
    const client = await connectedClient();
    const result = await client.callTool({ name: "keen_engine_version", arguments: {} });
    expect(result.content).toEqual([{ type: "text", text: ENGINE_VERSION }]);
  });
});
