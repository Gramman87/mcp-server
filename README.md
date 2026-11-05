# MCP Integration Server

[![CI](https://github.com/Gramman87/mcp-server/actions/workflows/ci.yml/badge.svg)](https://github.com/Gramman87/mcp-server/actions/workflows/ci.yml)

A [Model Context Protocol](https://modelcontextprotocol.io) server that gives an AI agent six tools over a fictional SaaS company's customer, ticket, documentation, and metrics data. It runs over both standard MCP transports from one set of tool definitions.

**See it working:** the [live demo](https://mcp-web-nine.vercel.app) ([source](https://github.com/Gramman87/mcp-web)) runs a Claude agent as an MCP client against the same six tools. The agent discovers them at runtime and decides which to call.

## Tools

| Tool | What it does |
| --- | --- |
| `get_metrics` | MRR, ARR, churn rate, DAU/MAU, and NPS |
| `get_customer` | Look up one account by name or ID |
| `list_customers` | List accounts, filtered by health or plan |
| `get_tickets` | Support tickets, filtered by customer or status |
| `search_docs` | Search documentation by title, category, or tag |
| `query_db` | Canned queries: `revenue_by_plan`, `at_risk_summary`, `churn_risk` |

All data is made up and lives in [`src/data.ts`](src/data.ts). Every tool is read-only and says so through MCP tool annotations.

## How it fits together

```mermaid
flowchart LR
  A[Desktop client] -- stdio --> S[src/server.ts]
  B[Remote client] -- Streamable HTTP --> H[src/http.ts]
  S --> C[createServer: tool definitions]
  H --> C
  C --> D[(src/data.ts)]
```

- **One definition, two transports.** `createServer()` holds the tools, and each entry point only attaches a transport.
- **Stateless HTTP.** Each `POST /mcp` builds its own server and transport, so there are no sessions to track and any instance can answer any request. The tradeoff is no server-initiated messages, which these tools don't need.
- **Bad input is a tool error, not a crash.** Inputs are validated with Zod, and an unknown customer comes back as `isError: true` so the model can read it and try something else.

## Run it

Requires Node 22 or newer.

```bash
npm ci
npm run build
```

**Over stdio**, for a client such as Claude Desktop:

```json
{
  "mcpServers": {
    "enterprise-data": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-server/dist/server.js"]
    }
  }
}
```

**Over Streamable HTTP**, on `127.0.0.1:3000` by default (set `PORT` and `HOST` to change it):

```bash
npm run start:http

curl -X POST localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"query_db","arguments":{"query_type":"churn_risk"}}}'
```

The HTTP server has no authentication. It binds to localhost by default for that reason, so put auth in front of it before exposing it anywhere.

## Tests

```bash
npm test
```

The tests use a real MCP client rather than calling handlers directly, over all three paths: in-memory, a spawned stdio process, and a live HTTP server. CI runs them on Node 22 and 24.
