import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { customers, metrics, tickets, docs } from "./data.js";
const server = new McpServer({
    name: "enterprise-data-server",
    version: "1.0.0",
});
// ─── Tool: get_metrics ────────────────────────────────────────────────────────
server.tool("get_metrics", "Returns current SaaS business metrics including MRR, ARR, churn rate, DAU/MAU, and NPS.", {}, async () => ({
    content: [{ type: "text", text: JSON.stringify(metrics, null, 2) }],
}));
// ─── Tool: get_customer ───────────────────────────────────────────────────────
server.tool("get_customer", "Look up a customer account by name or ID. Returns plan, MRR, health status, seat count, and CSM.", { query: z.string().describe("Customer name or ID to look up") }, async ({ query }) => {
    const q = query.toLowerCase();
    const match = customers.find((c) => c.name.toLowerCase().includes(q) || c.id.toLowerCase() === q);
    if (!match) {
        return { content: [{ type: "text", text: `No customer found matching "${query}".` }] };
    }
    return { content: [{ type: "text", text: JSON.stringify(match, null, 2) }] };
});
// ─── Tool: list_customers ─────────────────────────────────────────────────────
server.tool("list_customers", "List customer accounts, optionally filtered by health status or plan.", {
    health: z.enum(["healthy", "at-risk", "churning", "all"]).optional().describe("Filter by health status"),
    plan: z.string().optional().describe("Filter by plan name (e.g. Enterprise, Growth)"),
}, async ({ health, plan }) => {
    let result = customers;
    if (health && health !== "all")
        result = result.filter((c) => c.health === health);
    if (plan)
        result = result.filter((c) => c.plan.toLowerCase().includes(plan.toLowerCase()));
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
});
// ─── Tool: get_tickets ────────────────────────────────────────────────────────
server.tool("get_tickets", "Retrieve support tickets, optionally filtered by customer name or status.", {
    customer: z.string().optional().describe("Filter by customer name"),
    status: z.enum(["open", "resolved", "all"]).optional().describe("Filter by ticket status"),
}, async ({ customer, status }) => {
    let result = tickets;
    if (customer)
        result = result.filter((t) => t.customer.toLowerCase().includes(customer.toLowerCase()));
    if (status && status !== "all")
        result = result.filter((t) => t.status === status);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
});
// ─── Tool: search_docs ────────────────────────────────────────────────────────
server.tool("search_docs", "Search the documentation library by keyword or category.", { query: z.string().describe("Search term or category (e.g. api, onboarding, security)") }, async ({ query }) => {
    const q = query.toLowerCase();
    const results = docs.filter((d) => d.title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.tags.some((t) => t.includes(q)));
    if (results.length === 0) {
        return { content: [{ type: "text", text: "No documentation found matching that query." }] };
    }
    return { content: [{ type: "text", text: JSON.stringify(results, null, 2) }] };
});
// ─── Tool: query_db ───────────────────────────────────────────────────────────
server.tool("query_db", "Run a structured query against the customer database. Supported queries: revenue_by_plan, at_risk_summary, churn_risk.", { query_type: z.enum(["revenue_by_plan", "at_risk_summary", "churn_risk"]).describe("The type of query to run") }, async ({ query_type }) => {
    if (query_type === "revenue_by_plan") {
        const byPlan = {};
        for (const c of customers)
            byPlan[c.plan] = (byPlan[c.plan] ?? 0) + c.mrr;
        return { content: [{ type: "text", text: JSON.stringify(byPlan, null, 2) }] };
    }
    if (query_type === "at_risk_summary") {
        const atRisk = customers.filter((c) => c.health !== "healthy");
        const totalMRR = atRisk.reduce((sum, c) => sum + c.mrr, 0);
        return {
            content: [{
                    type: "text",
                    text: JSON.stringify({ count: atRisk.length, at_risk_mrr: totalMRR, accounts: atRisk }, null, 2),
                }],
        };
    }
    if (query_type === "churn_risk") {
        const churning = customers.filter((c) => c.health === "churning");
        return {
            content: [{
                    type: "text",
                    text: JSON.stringify({ churning_accounts: churning, total_mrr_at_risk: churning.reduce((s, c) => s + c.mrr, 0) }, null, 2),
                }],
        };
    }
    return { content: [{ type: "text", text: "Unknown query type." }] };
});
// ─── Start ────────────────────────────────────────────────────────────────────
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("MCP enterprise-data-server running on stdio");
}
main().catch(console.error);
