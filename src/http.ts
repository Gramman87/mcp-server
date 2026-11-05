import { createMcpHttpServer } from "./httpServer.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

createMcpHttpServer().listen(port, host, () => {
  console.error(`MCP enterprise-data-server running at http://${host}:${port}/mcp`);
});
