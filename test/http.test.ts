import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createMcpHttpServer } from "../src/httpServer.js";

describe("Streamable HTTP transport", () => {
  let server: Server;
  let base: string;

  before(async () => {
    server = createMcpHttpServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => new Promise((resolve) => server.close(resolve)));

  it("serves a real MCP client end to end", async () => {
    const client = new Client({ name: "http-test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
    const { tools } = await client.listTools();
    assert.equal(tools.length, 6);
    const result = await client.callTool({ name: "get_customer", arguments: { query: "hooli" } });
    const [first] = result.content as { text: string }[];
    assert.equal(JSON.parse(first.text).health, "churning");
    await client.close();
  });

  it("answers health checks", async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: "ok" });
  });

  it("rejects GET on the MCP endpoint", async () => {
    const res = await fetch(`${base}/mcp`);
    assert.equal(res.status, 405);
    assert.equal(res.headers.get("allow"), "POST");
  });

  it("returns 404 for unknown paths", async () => {
    assert.equal((await fetch(`${base}/nope`)).status, 404);
  });

  it("returns a JSON-RPC parse error for malformed JSON", async () => {
    const res = await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{nope" });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, -32700);
  });

  it("rejects oversized request bodies", async () => {
    const res = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "x".repeat(1024 * 1024 + 1),
    });
    assert.equal(res.status, 413);
  });
});
