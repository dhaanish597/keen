#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { realDeps } from "./deps.ts";
import { createServer } from "./server.ts";

async function main(): Promise<void> {
  const server = createServer(realDeps());
  await server.connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
  // stdout carries the MCP protocol, so diagnostics go to stderr only, and only the error name.
  console.error("keen-mcp failed to start:", error instanceof Error ? error.name : "error");
  process.exit(1);
});
