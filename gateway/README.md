# MCP Scout — MCP server (ToolBroker gateway v1)

The same search engine as the [MCP Scout Apify actor](https://apify.com/01010101/mcp-scout), exposed as a **native MCP server** so any agent can add it directly and discover tools mid-task.

This is the free `find_tool` front door of the ToolBroker gateway. A future paid `call_tool` (x402 per-call proxy to vetted tools) builds on top.

## Tools

**`find_mcp_server`** (free) — describe a task in plain language, get ranked MCP servers from multiple registries (official MCP registry + PulseMCP), deduplicated, with paste-ready `claude mcp add` commands and JSON configs.
Input: `{ query: string, maxResults?: 1-25, requireRemote?: boolean }`

**`call_tool`** (paid, this is the "take a %" surface) — proxy a single tool call to a remote MCP server discovered above. The gateway connects, invokes the tool, **meters the call** (flat `$0.01` gateway fee + pass-through of any downstream x402 charge), and returns the result. Lets an agent *use* a capability without installing anything.
Input: `{ url: string, toolName: string, args?: object }`

The discovery→call loop is the product: `find_mcp_server` is the free front door that drives volume into the paid `call_tool`.

## Run locally

```bash
cd gateway
npm install
npm test            # server smoke: initialize + tools/list + live search
npm run test:proxy  # proxy + metering: connect -> callTool -> ledger
```

## Metering / how the money is booked

Every successful `call_tool` appends a billable event to `ledger.jsonl` (path overridable via `TOOLBROKER_LEDGER`; fee via `TOOLBROKER_FEE_USD`). Failed calls are **not** billed. This local ledger is the stand-in for real settlement — in production this event is where an **x402** on-chain settlement or a **Stripe Machine Payments Protocol** charge is finalized. Wiring that settlement is the only piece that needs a funded wallet / merchant account; the proxy + metering mechanics are already proven.

## Add to Claude Code

```bash
claude mcp add mcp-scout -- node C:/Users/oleo/Desktop/toolbroker/gateway/src/server.js
```

Or in a client's `mcpServers` config:

```json
{
  "mcpServers": {
    "mcp-scout": {
      "command": "node",
      "args": ["C:/Users/oleo/Desktop/toolbroker/gateway/src/server.js"]
    }
  }
}
```

Then, mid-task, an agent can call `find_mcp_server({ query: "query a Postgres database" })` and get back the exact server + setup to wire up.

## Roadmap to the paid gateway

1. **v1 (this)** — free `find_mcp_server`. Distribution: agents add it; it makes ToolBroker the discovery layer.
2. **v2** — add `call_tool`: proxy a call to a discovered remote MCP server, wrapped in x402 payment (agent pays per call, we take a markup on the underlying cost). Reuses this same index for discovery.
3. **v3** — "if no tool exists, we build one": premium tier that generates a small MCP server on demand for an unmet need.
