import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/createServer.js";

const client = new Client({ name: "test-client", version: "1.0.0" });

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { type: string; text: string }[];
  return { isError: result.isError === true, text: first.text };
}

const json = async (name: string, args?: Record<string, unknown>) => JSON.parse((await call(name, args)).text);

describe("tools over the MCP protocol", () => {
  before(async () => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createServer().connect(serverSide);
    await client.connect(clientSide);
  });

  after(() => client.close());

  it("advertises all six tools as read-only", async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      "get_customer",
      "get_metrics",
      "get_tickets",
      "list_customers",
      "query_db",
      "search_docs",
    ]);
    for (const tool of tools) assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
  });

  it("get_metrics returns ARR consistent with MRR", async () => {
    const metrics = await json("get_metrics");
    assert.equal(metrics.arr, metrics.mrr * 12);
  });

  it("get_customer finds by partial name and by exact ID", async () => {
    assert.equal((await json("get_customer", { query: "acme" })).id, "C001");
    assert.equal((await json("get_customer", { query: "c003" })).name, "Initech");
  });

  it("get_customer reports an unknown customer as a tool error", async () => {
    const result = await call("get_customer", { query: "Nonexistent" });
    assert.equal(result.isError, true);
    assert.match(result.text, /No customer found/);
  });

  it("rejects empty queries instead of matching everything", async () => {
    for (const [tool, query] of [["get_customer", ""], ["get_customer", "   "], ["search_docs", ""]]) {
      assert.equal((await call(tool, { query })).isError, true, `${tool} with ${JSON.stringify(query)}`);
    }
  });

  it("list_customers filters by health and plan together", async () => {
    assert.equal((await json("list_customers")).length, 5);
    assert.equal((await json("list_customers", { health: "all" })).length, 5);
    const growthAtRisk = await json("list_customers", { health: "at-risk", plan: "growth" });
    assert.deepEqual(growthAtRisk.map((c: { name: string }) => c.name), ["Initech"]);
  });

  it("get_tickets filters by customer and status", async () => {
    const open = await json("get_tickets", { status: "open" });
    assert.deepEqual(open.map((t: { id: string }) => t.id), ["T-1042", "T-1039"]);
    assert.equal((await json("get_tickets", { customer: "hooli" })).length, 1);
  });

  it("search_docs matches title, category, and tags", async () => {
    assert.equal((await json("search_docs", { query: "reference" }))[0].id, "D002");
    assert.equal((await json("search_docs", { query: "trust" }))[0].id, "D003");
    assert.equal((await json("search_docs", { query: "webhooks" }))[0].id, "D005");
    assert.equal((await call("search_docs", { query: "zzz" })).isError, true);
  });

  it("query_db computes revenue and risk from customer data", async () => {
    assert.deepEqual(await json("query_db", { query_type: "revenue_by_plan" }), { Enterprise: 66100, Growth: 31200 });
    const risk = await json("query_db", { query_type: "at_risk_summary" });
    assert.equal(risk.count, 2);
    assert.equal(risk.at_risk_mrr, 31200);
    assert.equal((await json("query_db", { query_type: "churn_risk" })).total_mrr_at_risk, 12300);
  });

  it("rejects a query type outside the allowed list", async () => {
    assert.equal((await call("query_db", { query_type: "drop_tables" })).isError, true);
  });
});
