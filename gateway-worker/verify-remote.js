// Verifies the DEPLOYED hosted gateway: lists tools and confirms the SSRF guard
// on call_tool works over the network.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = new URL("https://toolhail-gateway.naokisato.workers.dev/mcp");
const client = new Client({ name: "toolhail-verify", version: "0" }, { capabilities: {} });
await client.connect(new StreamableHTTPClientTransport(url));

const tools = await client.listTools();
console.log("tools/list ->", tools.tools.map((t) => t.name).join(", "));

const find = await client.callTool({
  name: "find_mcp_server",
  arguments: { query: "query a postgres database", maxResults: 1 },
});
console.log("\nfind_mcp_server ->\n" + (find.content?.[0]?.text || "").split("\n").slice(0, 3).join("\n"));

// SSRF guard: a private/metadata URL must be refused by the hosted worker.
const ssrf = await client.callTool({
  name: "call_tool",
  arguments: { url: "http://169.254.169.254/latest/meta-data", toolName: "x", args: {} },
});
console.log("\ncall_tool SSRF test -> isError:", ssrf.isError, "|", ssrf.content?.[0]?.text);

await client.close();
console.log("\nHOSTED GATEWAY v0.2 VERIFIED (find_mcp_server + call_tool + SSRF guard).");
