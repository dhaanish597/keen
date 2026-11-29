// Spawns the real stdio entry point the way Kiro does: initialize, tools/list, one call.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { TOOL_NAMES } from "./helpers/generators.ts";
const ROOT = join(import.meta.dirname, "..", "..", "..");
async function spawnClient(cwd: string): Promise<{ client: Client; stderr: () => string }> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(ROOT, "packages", "mcp", "src", "index.ts")],
    cwd,
    stderr: "pipe",
  });
  let errors = "";
  transport.stderr?.on("data", (chunk: Buffer) => void (errors += chunk.toString()));
  const client = new Client({ name: "smoke", version: "0.0.0" });
  await client.connect(transport);
  return { client, stderr: () => errors };
}
describe("keen-mcp over stdio", () => {
  it("initialises, lists the seven tools and the resources, and answers calls from the repo root", async () => {
    const { client, stderr } = await spawnClient(ROOT);
    try {
      expect(client.getServerVersion()?.name).toBe("keen");
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
      const signals = await client.callTool({ name: "list_signal_types", arguments: {} });
      expect(signals.isError).toBeUndefined();
      const dev = await client.callTool({ name: "run_corpus_eval", arguments: { split: "dev" } });
      expect((dev.structuredContent as { manifestMatch: boolean }).manifestMatch).toBe(true);
      const resources = await client.listResources();
      expect(resources.resources.map((r) => r.uri)).toContain("keen://signals");
      expect(stderr()).toBe("");
    } finally {
      await client.close();
    }
  }, 30_000);
  it("finds the checkout from another working directory", async () => {
    const { client } = await spawnClient("/tmp");
    try {
      const out = await client.callTool({ name: "run_corpus_eval", arguments: { split: "train" } });
      expect(out.isError).toBeUndefined();
    } finally {
      await client.close();
    }
  }, 30_000);
});
