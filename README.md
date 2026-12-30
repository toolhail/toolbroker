# ToolHail

**A guarded MCP gateway: let your agent use tools you haven't vetted.** ToolHail lets an AI agent find an [MCP](https://modelcontextprotocol.io) (Model Context Protocol) server for a task and call it without installing it, and checks every call before it runs.

- 🔎 **`find_mcp_server`** *(free, no key)*: describe a capability in plain language (`"query a Postgres database"`, `"send a Slack message"`) and get ranked, deduplicated MCP servers from the major registries with setup.
- 🧪 **`preflight`** *(free, no key)*: ask what `call_tool` **would** do with a tool name and arguments. The same guards run and the same receipt comes back, with `would-allow` or `would-refuse` and the gate that decided. Nothing is executed, nothing is billed, no remote server is contacted.
- 🛡️ **`call_tool`** *(pay per call with x402 — no key, no sign-up — or a free API key during early access)*: proxy one call to a remote MCP server, behind these guards:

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
2. **Check** *(optional, free)*: the agent asks `preflight` whether the call would be allowed, and gets the gate decision without paying or executing anything.
3. **Call**: the agent calls the tool via `call_tool`; the guards run first, and a refusal executes and bills nothing.
4. **Run and record**: allowed calls go out in one hop and come back sanitized, with a receipt.

## Paying with x402

`call_tool` is payable by an agent with no key, no sign-up and no human in the
loop. The gateway speaks **x402 v2**: the `PAYMENT-REQUIRED` response header
carries the base64 `PaymentRequired` object, and a client pays by sending a
signed USDC authorization in `PAYMENT-SIGNATURE` (the older `X-PAYMENT` is
still accepted, and the 402 body still carries the v1 payload, so v1 clients
keep working).

The header also advertises the `bazaar` discovery extension as an MCP tool —
identified by the (`resource.url`, `toolName`) tuple — so a discovery service
can catalogue the route. The advertised `inputSchema` is read from the live
tool definition, so it cannot drift from what `tools/list` returns.

Check the payload against Coinbase's validator at any time, no account needed:

```bash
curl -X POST https://api.cdp.coinbase.com/platform/v2/x402/validate \
  -H "Content-Type: application/json" \
  -d '{"resource":"https://mcp.toolhail.com/x402","method":"GET"}'
```

An MCP transport cannot be live-probed, so that validator always reports
`valid: false` with `rejectionReason: "transport type mcp cannot be validated
via live probe"`. Read the `preflight` array instead — every applicable check
should pass. **Settlement still runs on Base Sepolia**, so the route is not yet
payable with real funds; see the notes in `gateway-worker/wrangler.jsonc`.

## Why it exists

An agent's toolset is fixed when you configure it, and the safe default is to keep it small. But real tasks keep needing tools you didn't add. Installing every server you might need means trusting all of them with your agent's full freedom; refusing means the agent gives up. ToolHail is the middle option: the agent can reach a tool nobody vetted in advance, but it can't write without saying so, and every call leaves a trace.

## Repo layout

| Path | What |
|------|------|
| [`apify-mcp-scout/`](apify-mcp-scout/) | MCP Scout — the discovery engine, published on the Apify Store (**live**) |
| [`gateway-worker/`](gateway-worker/) | Hosted MCP gateway on Cloudflare Workers — `find_mcp_server` + `preflight` + `call_tool` (**live** at `mcp.toolhail.com`) |
| [`gateway/`](gateway/) | Reference gateway + Stripe metering + tests |
| [`landing/`](landing/) | `toolhail.com` site (landing + guide + `llms.txt`) |
| [`registry/`](registry/) | MCP registry listing metadata (`server.json`) + submission playbook |
| [`dashboard/`](dashboard/) | Private revenue/usage dashboard |
| [`brand/`](brand/) | Brand assets |

## Built on

Model Context Protocol · Cloudflare Workers · Stripe · Apify
