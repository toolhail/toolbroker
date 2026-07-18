// Verifies the hosted gateway at its custom domain mcp.toolhail.com.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = new URL("https://mcp.toolhail.com/mcp");
const client = new Client({ name: "toolhail-verify", version: "0" }, { capabilities: {} });
await client.connect(new StreamableHTTPClientTransport(url));

const tools = await client.listTools();
console.log("mcp.toolhail.com tools/list ->", tools.tools.map((t) => t.name).join(", "));

const find = await client.callTool({
  name: "find_mcp_server",
  arguments: { query: "send messages to slack channels", maxResults: 1 },
});
console.log("find_mcp_server ->", (find.content?.[0]?.text || "").split("\n")[2] || "");

await client.close();
console.log("\nCUSTOM DOMAIN VERIFIED — https://mcp.toolhail.com/mcp is a live MCP server.");
