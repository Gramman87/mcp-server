import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { customers, metrics, tickets, docs } from "./data.js";

const asJson = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
});

const notFound = (message: string) => ({
  content: [{ type: "text" as const, text: message }],
  isError: true,
});

// Every tool only reads demo data, so clients can call them without asking for confirmation.
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

// Built fresh for each connection: an McpServer can only be attached to one transport at a time.
export function createServer() {
  const server = new McpServer({
    name: "enterprise-data-server",
    version: "1.1.0",
  });

  server.registerTool(
    "get_metrics",
    {
      description: "Returns current SaaS business metrics including MRR, ARR, churn rate, DAU/MAU, and NPS.",
      annotations: readOnly,
    },
    async () => asJson(metrics)
  );

  server.registerTool(
    "get_customer",
    {
      description: "Look up a customer account by name or ID. Returns plan, MRR, health status, seat count, and CSM.",
      inputSchema: { query: z.string().trim().min(1).describe("Customer name or ID to look up") },
      annotations: readOnly,
    },
    async ({ query }) => {
      const q = query.toLowerCase();
      const match = customers.find((c) => c.name.toLowerCase().includes(q) || c.id.toLowerCase() === q);
      return match ? asJson(match) : notFound(`No customer found matching "${query}".`);
    }
  );

  server.registerTool(
    "list_customers",
    {
      description: "List customer accounts, optionally filtered by health status or plan.",
      inputSchema: {
        health: z.enum(["healthy", "at-risk", "churning", "all"]).optional().describe("Filter by health status"),
        plan: z.string().optional().describe("Filter by plan name (e.g. Enterprise, Growth)"),
      },
      annotations: readOnly,
    },
    async ({ health, plan }) => {
      let result = customers;
      if (health && health !== "all") result = result.filter((c) => c.health === health);
      if (plan) result = result.filter((c) => c.plan.toLowerCase().includes(plan.toLowerCase()));
      return asJson(result);
    }
  );

  server.registerTool(
    "get_tickets",
    {
      description: "Retrieve support tickets, optionally filtered by customer name or status.",
      inputSchema: {
        customer: z.string().optional().describe("Filter by customer name"),
        status: z.enum(["open", "resolved", "all"]).optional().describe("Filter by ticket status"),
      },
      annotations: readOnly,
    },
    async ({ customer, status }) => {
      let result = tickets;
      if (customer) result = result.filter((t) => t.customer.toLowerCase().includes(customer.toLowerCase()));
      if (status && status !== "all") result = result.filter((t) => t.status === status);
      return asJson(result);
    }
  );

  server.registerTool(
    "search_docs",
    {
      description: "Search the documentation library by keyword or category.",
      inputSchema: {
        query: z.string().trim().min(1).describe("Search term or category (e.g. api, onboarding, security)"),
      },
      annotations: readOnly,
    },
    async ({ query }) => {
      const q = query.toLowerCase();
      const results = docs.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q) ||
          d.tags.some((t) => t.includes(q))
      );
      return results.length > 0 ? asJson(results) : notFound(`No documentation found matching "${query}".`);
    }
  );

  server.registerTool(
    "query_db",
    {
      description:
        "Run a structured query against the customer database. Supported queries: revenue_by_plan, at_risk_summary, churn_risk.",
      inputSchema: {
        query_type: z.enum(["revenue_by_plan", "at_risk_summary", "churn_risk"]).describe("The type of query to run"),
      },
      annotations: readOnly,
    },
    async ({ query_type }) => {
      if (query_type === "revenue_by_plan") {
        const byPlan: Record<string, number> = {};
        for (const c of customers) byPlan[c.plan] = (byPlan[c.plan] ?? 0) + c.mrr;
        return asJson(byPlan);
      }
      const accounts =
        query_type === "at_risk_summary"
          ? customers.filter((c) => c.health !== "healthy")
          : customers.filter((c) => c.health === "churning");
      const mrr = accounts.reduce((sum, c) => sum + c.mrr, 0);
      return query_type === "at_risk_summary"
        ? asJson({ count: accounts.length, at_risk_mrr: mrr, accounts })
        : asJson({ churning_accounts: accounts, total_mrr_at_risk: mrr });
    }
  );

  return server;
}
