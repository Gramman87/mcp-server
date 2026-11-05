import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./createServer.js";

async function main() {
  await createServer().connect(new StdioServerTransport());
  // stdout carries the protocol, so anything human-readable has to go to stderr.
  console.error("MCP enterprise-data-server running on stdio");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
