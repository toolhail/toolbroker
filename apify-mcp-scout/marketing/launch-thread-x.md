# X/Twitter launch thread (one tweet per block)

---

Your AI agent could use 10,000+ MCP servers.

It uses almost none — it can't discover them, and can't use them without a human wiring them up.

I built ToolHail to fix both. It's live, and your agent can add it in one line. 🧵

---

Point any MCP client at it:

claude mcp add --transport http toolhail https://mcp.toolhail.com/mcp

Now your agent has two tools 👇

---

find_mcp_server (free): describe a task → ranked MCP servers from every registry, deduped, with paste-ready config.

Hosted remotes rank first, so an agent can use them with zero install.

"query a Postgres database" → the right server + setup, instantly.

---

call_tool (paid): invoke a discovered tool WITHOUT installing anything.

ToolHail proxies the call and meters it. The agent pays per use.

So the loop is: gap → find → call → keep working. No human in the middle.

---

The rails for agents *paying* (ACP, x402, Agent Pay…) are built.

What's missing is the layer that tells an agent what's worth paying for — and lets it use the thing on the spot.

Discovery + execution is the front door of agentic commerce.

---

Discovery is free. Execution is metered so an agent can just use it.

Try it: https://toolhail.com
Add the gateway: https://mcp.toolhail.com/mcp
Discovery engine on @apify: https://apify.com/01010101/mcp-scout

Built solo, shipped fast. Follow along 👇
