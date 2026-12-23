# ToolHail

**A guarded MCP gateway: let your agent use tools you haven't vetted.** ToolHail lets an AI agent find an [MCP](https://modelcontextprotocol.io) (Model Context Protocol) server for a task and call it without installing it, and checks every call before it runs.

- 🔎 **`find_mcp_server`** *(free, no key)*: describe a capability in plain language (`"query a Postgres database"`, `"send a Slack message"`) and get ranked, deduplicated MCP servers from the major registries with setup.
- 🛡️ **`call_tool`** *(free API key during early access)*: proxy one call to a remote MCP server, behind these guards:

| Guard | What happens |
|---|---|
| Write default-deny | Tools named like `create`/`update`/`delete`/`send`/`pay`/`deploy` are refused unless the call passes `allowWrite: true` |
| Loud refusals | Refusals carry `policy: true` and a reason, so harnesses don't confuse them with errors and agents stop retrying variations |
| Untrusted output | Downstream output is stripped of control/ANSI characters and labelled as data, not instructions |
| Receipts | Every call, refused ones included, returns server, tool, gate decision, outcome and price |
| SSRF guard | Public HTTPS only; loopback, private ranges and metadata IPs blocked |
| Spend cap | `maxSpendUsd` refuses the call before it runs if the fee would exceed it |

Self-hosters also get `TOOLHAIL_ALLOWED_TOOLS`, `TOOLHAIL_BLOCKED_TOOLS`, `TOOLHAIL_ALLOWED_HOSTS` and `TOOLHAIL_ARG_LIMITS` (per-argument ceilings such as `daily_budget <= 500`), configured per gateway.

**Known limits:** the write check is name-based, so a write hidden behind an innocent name, or a catch-all tool like `mutate`, is not caught by it. Per-account spend windows that read live account state are the planned fix and are not built.

Get a key: https://mcp.toolhail.com/keys

## Use it

**Hosted MCP endpoint** (Streamable HTTP):

```
https://mcp.toolhail.com/mcp
```

Add it to Claude Code (or any MCP client):

```bash
claude mcp add --transport http toolhail https://mcp.toolhail.com/mcp
```

**MCP Scout on the Apify Store** — the discovery engine as a standalone, pay-per-search actor:
https://apify.com/01010101/mcp-scout

**Site:** https://toolhail.com · **Guide:** https://toolhail.com/guide

## How it works

1. **Find**: the agent asks `find_mcp_server` for a capability and gets hosted servers it can call right away.
2. **Check**: the agent calls the tool via `call_tool`; the guards run first, and a refusal executes and bills nothing.
3. **Run and record**: allowed calls go out in one hop and come back sanitized, with a receipt.

## Why it exists

An agent's toolset is fixed when you configure it, and the safe default is to keep it small. But real tasks keep needing tools you didn't add. Installing every server you might need means trusting all of them with your agent's full freedom; refusing means the agent gives up. ToolHail is the middle option: the agent can reach a tool nobody vetted in advance, but it can't write without saying so, and every call leaves a trace.

## Repo layout

| Path | What |
|------|------|
| [`apify-mcp-scout/`](apify-mcp-scout/) | MCP Scout — the discovery engine, published on the Apify Store (**live**) |
| [`gateway-worker/`](gateway-worker/) | Hosted MCP gateway on Cloudflare Workers — `find_mcp_server` + `call_tool` (**live** at `mcp.toolhail.com`) |
| [`gateway/`](gateway/) | Reference gateway + Stripe metering + tests |
| [`landing/`](landing/) | `toolhail.com` site (landing + guide + `llms.txt`) |
| [`registry/`](registry/) | MCP registry listing metadata (`server.json`) + submission playbook |
| [`dashboard/`](dashboard/) | Private revenue/usage dashboard |
| [`brand/`](brand/) | Brand assets |

## Built on

Model Context Protocol · Cloudflare Workers · Stripe · Apify
