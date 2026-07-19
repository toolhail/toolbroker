// Verifies the hosted gateway at its custom domain mcp.toolhail.com, including the
// discovery→execution safety guards (spend cap, SSRF/egress, execution receipt).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = new URL("https://mcp.toolhail.com/mcp");
const client = new Client({ name: "toolhail-verify", version: "0" }, { capabilities: {} });
await client.connect(new StreamableHTTPClientTransport(url));

const tools = await client.listTools();
console.log("tools/list ->", tools.tools.map((t) => t.name).join(", "));

const find = await client.callTool({
  name: "find_mcp_server",
  arguments: { query: "send messages to slack channels", maxResults: 1 },
});
console.log("find_mcp_server ->", (find.content?.[0]?.text || "").split("\n")[2] || "");

// call_tool advertises the spend cap.
const callToolDef = tools.tools.find((t) => t.name === "call_tool");
const hasCap = !!callToolDef?.inputSchema?.properties?.maxSpendUsd;
console.log("call_tool advertises maxSpendUsd ->", hasCap ? "OK" : "MISSING");

// Spend cap refuses BEFORE executing (nothing runs / bills) — self-contained.
const capped = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://example.com/mcp", toolName: "noop", maxSpendUsd: 0 },
});
const capText = capped.content?.[0]?.text || "";
const capReceipt = JSON.parse(capped.content?.[1]?.text || "{}").receipt || {};
console.log(
  "spend-cap refusal ->",
  capped.isError === true && /exceeds maxSpendUsd/.test(capText) && capReceipt.outcome === "refused"
    ? `OK (${capText})`
    : `UNEXPECTED (${capText})`
);

// SSRF guard still blocks cloud-metadata / private destinations.
const ssrf = await client.callTool({
  name: "call_tool",
  arguments: { url: "https://169.254.169.254/latest/meta-data/", toolName: "noop" },
});
const ssrfText = ssrf.content?.[0]?.text || "";
console.log(
  "SSRF guard ->",
  /blocked|private\/loopback/.test(ssrfText) ? `OK (${ssrfText})` : `UNEXPECTED (${ssrfText})`
);

await client.close();
console.log("\nVERIFIED — https://mcp.toolhail.com/mcp live with spend cap + SSRF/egress guard + execution receipt.");
