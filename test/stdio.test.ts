import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

describe("stdio transport", () => {
  it("serves a real MCP client over a spawned process", async () => {
    const client = new Client({ name: "stdio-test", version: "1.0.0" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", "src/server.ts"] }));
    const { tools } = await client.listTools();
    assert.equal(tools.length, 6);
    await client.close();
  });
});
