// ToolHail gateway — hosted MCP server on Cloudflare Workers.
// Streamable HTTP at /mcp. Two tools:
//   find_mcp_server (free)  — discover the best MCP servers for a task
//   call_tool       (paid)  — proxy a call to a discovered remote MCP server,
//                             SSRF-guarded, and settle it as a Stripe meter event
//                             (no-ops when Stripe isn't configured).
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { findMcpServers } from "./search.js";
import { callRemote } from "./proxy.js";
import { reportPaidCall } from "./billing.js";

export class ToolHailMCP extends McpAgent {
  server = new McpServer({ name: "toolhail", version: "0.2.0" });

  async init() {
    this.server.tool(
      "find_mcp_server",
      {
        query: z.string().describe("Plain-language description of the capability you need, e.g. 'query a Postgres database'."),
        maxResults: z.number().int().min(1).max(25).optional().describe("How many ranked matches to return (default 5)."),
        requireRemote: z.boolean().optional().describe("Only return servers with a hosted remote endpoint (usable immediately)."),
      },
      async ({ query, maxResults, requireRemote }) => {
        const out = await findMcpServers(query, { maxResults: maxResults ?? 5, requireRemote: !!requireRemote });
        const lines = out.results.map(
          (r) => `${r.rank}. ${r.title || r.name}\n   ${r.description}\n   why: ${r.why}\n   setup: ${r.setup[0]?.claudeCodeCommand || "(no automatic setup)"}`
        );
        const summary = out.results.length
          ? `Top ${out.results.length} of ${out.totalCandidates} MCP servers for "${query}":\n\n${lines.join("\n\n")}`
          : `No matching MCP servers found for "${query}".`;
        return { content: [{ type: "text", text: summary }, { type: "text", text: JSON.stringify(out) }] };
      }
    );

    this.server.tool(
      "call_tool",
      {
        url: z.string().describe('Remote MCP server URL (the "remotes[].url" from a find_mcp_server result).'),
        toolName: z.string().describe("Name of the tool to call on that server."),
        args: z.object({}).passthrough().optional().describe("Arguments object to pass to the tool."),
      },
      async ({ url, toolName, args }) => {
        const proxied = await callRemote({ url, toolName, args: args || {} });
        const settle = proxied.ok ? await reportPaidCall(this.env) : { reported: false, note: "call failed" };
        const header = proxied.ok
          ? `Proxied ${toolName} @ ${url}${settle.reported ? " — billed (metered)" : ` (billing: ${settle.note})`}`
          : `Proxy failed for ${toolName} @ ${url}: ${proxied.note}`;
        return {
          isError: !proxied.ok,
          content: [
            { type: "text", text: header },
            { type: "text", text: JSON.stringify(proxied.result ?? null) },
          ],
        };
      }
    );
  }
}

export default ToolHailMCP.serve("/mcp");
