import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./createServer.js";

const MAX_BODY_BYTES = 1024 * 1024;

class BodyTooLarge extends Error {}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

function rpcError(res: ServerResponse, status: number, code: number, message: string) {
  sendJson(res, status, { jsonrpc: "2.0", error: { code, message }, id: null });
}

async function readJson(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new BodyTooLarge();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

// Stateless mode: each POST gets its own server and transport, so there are no sessions
// to track and any instance can answer any request.
async function handleMcp(req: IncomingMessage, res: ServerResponse) {
  let body: unknown;
  try {
    body = await readJson(req);
  } catch (error) {
    if (error instanceof BodyTooLarge) return rpcError(res, 413, -32600, "Request body too large");
    return rpcError(res, 400, -32700, "Parse error");
  }

  const server = createServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}

export function createMcpHttpServer(): Server {
  return createHttpServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;

    if (path === "/health" && req.method === "GET") return sendJson(res, 200, { status: "ok" });
    if (path !== "/mcp") return sendJson(res, 404, { error: "Not found" });
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return rpcError(res, 405, -32000, "Method not allowed: this server is stateless and only accepts POST");
    }

    handleMcp(req, res).catch((error) => {
      console.error(error);
      if (!res.headersSent) rpcError(res, 500, -32603, "Internal server error");
    });
  });
}
