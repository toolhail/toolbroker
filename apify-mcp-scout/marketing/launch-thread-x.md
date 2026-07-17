# X/Twitter launch thread (paste one tweet per line block)

---

There are 10,000+ MCP servers your AI agent could be using right now.

It uses none of them, because it has no idea they exist.

I built a fix: MCP Scout — a search engine for MCP servers that agents can query for 2 cents. 🧵

---

The problem: when Claude/Cursor hits a task with no tool for it, a HUMAN has to go registry-crawling, compare half-documented servers, and hand-write configs.

The agent that needed the tool just… waits.

---

MCP Scout: describe the task in plain language → get ranked MCP servers from multiple registries, deduped, with the exact `claude mcp add` command and JSON config ready to paste.

Hosted remotes rank first — zero install, agents can use them instantly.

---

The fun part: it runs on @apify, so it's callable BY agents via MCP.

Agent hits a capability gap → asks MCP Scout → wires up the tool → keeps working.

Self-extending agents, today, for $0.02 a search.

---

The rails for agents PAYING for things are built (ACP, x402, Agent Pay…).

What's missing is the layer that tells agents what's worth paying for.

Discovery is the front door of agentic commerce. MCP Scout is my v1.

---

Try it (free tier covers your first searches):
https://apify.com/01010101/mcp-scout

Built solo, shipped in a day. Next: a gateway where discovery is free and agents pay per call. Follow along 👇
