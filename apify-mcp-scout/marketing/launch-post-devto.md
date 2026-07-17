---
title: "Your AI agent can now find its own tools — and it costs 2 cents"
published: false
tags: ai, mcp, agents, devtools
---

There are more than **10,000 MCP servers** indexed across public registries right now. Your AI agent can use almost none of them — not because it can't, but because it has no idea they exist.

When Claude (or Cursor, or any MCP client) hits a task it has no tool for, the workflow today is: the *human* goes registry-crawling, compares half-documented servers, figures out whether the thing is a hosted remote or an npm package or a Python package, and hand-writes the config. The agent — the one that actually needed the tool — just waits.

I built **[MCP Scout](https://apify.com/01010101/mcp-scout)** to close that loop.

## What it does

You (or your agent) describe a task in plain language:

```json
{ "query": "read and send gmail emails", "maxResults": 3 }
```

MCP Scout searches multiple registries at once (the official Model Context Protocol registry + PulseMCP), deduplicates the results, and ranks them **for usability, not just keyword relevance**:

- hosted remotes rank higher (zero install — an agent can use them immediately)
- actively maintained servers rank higher
- GitHub stars break ties

Every result comes back with the exact setup, ready to paste:

```
claude mcp add --transport http gmail https://waystation.ai/gmail/mcp
```

…plus the JSON `mcpServers` snippet for Claude Desktop / Cursor, in remote, npm, and PyPI variants. No README spelunking.

## The interesting part: agents are the users

MCP Scout runs on Apify, which means it's automatically callable **by agents** through Apify's MCP integration. So the loop becomes:

1. Agent hits a capability gap mid-task
2. Agent calls MCP Scout ("I need to query Postgres")
3. Agent gets back a ranked list with configs
4. Agent (or its human, one paste later) wires up the tool and continues

A search costs **$0.02**. That's the whole pricing model — no subscription, no tiers. It's priced so an agent can call it without anyone thinking about it.

## Why I think tool discovery is the next infrastructure layer

Agentic payments went mainstream this year — Stripe's ACP, Google's UCP, Mastercard's Agent Pay, Coinbase's x402 crossing 50M transactions. The rails for agents *paying* for things are built. What's missing is the layer that tells an agent **what's worth paying for**. Discovery is the front door of agentic commerce, and today that door is a pile of registry tabs open in a human's browser.

MCP Scout is my v1 of that layer. Next up: a gateway where discovery stays free and agents pay per *call* to vetted tools. If that interests you, follow along.

**Try it**: [apify.com/01010101/mcp-scout](https://apify.com/01010101/mcp-scout) — the first searches are on Apify's free tier, so it costs you nothing to see your own results.

*Built solo, shipped in a day, with Claude Code doing the heavy lifting.*
