# ToolHail — MCP registry submission kit

Getting ToolHail listed in the registries that AI agents (and the discovery layers agents rely on) actually query. Submit to all five. This is the single highest-leverage move for agent-side discoverability — it's literally where they look.

> Note: several of these require *your* logged-in account and a final "submit/publish" click. This file is the paste-ready content + exact steps; do the final submit yourself (or ask Claude to drive the browser and you confirm the last click).

---

## Canonical metadata (paste this everywhere)

| Field | Value |
|-------|-------|
| **Name** | ToolHail |
| **Namespace (official registry)** | `com.toolhail/gateway` (domain-verified via toolhail.com) |
| **Tagline** | The discovery-and-payment layer for AI agents |
| **Description** | Find the right MCP server for any task and call it — paying per use — without installing anything. `find_mcp_server` searches every major MCP registry and returns ranked, ready-to-use servers; `call_tool` proxies and meters a call to any remote MCP server. |
| **Remote endpoint** | `https://mcp.toolhail.com/mcp` (Streamable HTTP) |
| **Transport** | Streamable HTTP (remote, no install) |
| **Auth** | None to connect. `call_tool` is paid: x402 per call (keyless) or an API key. |
| **Tools** | `find_mcp_server` (free), `preflight` (free), `call_tool` (paid) |
| **Homepage** | https://toolhail.com |
| **Guide** | https://toolhail.com/guide |
| **Repository** | https://github.com/toolhail/toolbroker |
| **License** | (your call — see note at bottom) |

**Install snippet (for any listing that shows one):**
```bash
claude mcp add --transport http toolhail https://mcp.toolhail.com/mcp
```

**Tags / keywords:** `aggregator`, `mcp-registry`, `tool-discovery`, `gateway`, `remote`, `payments`, `agent-tools`

---

## 1. Official MCP Registry — `registry.modelcontextprotocol.io`

The authoritative source; other registries mirror from it. Uses `server.json` + the `mcp-publisher` CLI.

**Namespace is domain-verified, not GitHub-verified.** `com.toolhail/*` is the reverse-DNS form of
`toolhail.com`, proved by `landing/.well-known/mcp-registry-auth`, which publishes the ed25519
**public** key. Publishing requires the matching **private** key (64-char hex, never in this repo —
see the warning below). This deliberately drops the GitHub dependency: the old
`io.github.toolhail/*` namespace required a GitHub OAuth token, which expired on 2026-12-23.

> **The private key is yours to hold and yours alone.** Keep it outside this repo, pass it only
> with `--private-key-file`, and never paste it into a chat, a commit, or a CI log. If it is lost,
> regenerate the pair and republish `.well-known/mcp-registry-auth` with the new public key.

```bash
# one-time: install the publisher CLI (see modelcontextprotocol.io/registry docs)
mcp-publisher init          # generates a schema-current server.json template
# merge the values from ./server.json in this folder into the generated file
# domain auth: needs the ed25519 private key matching the published public key
mcp-publisher login http --domain=toolhail.com --private-key-file=/path/to/mcp-key.hex
mcp-publisher publish
```

`./server.json` here is a ready starting point. `mcp-publisher init` pins the current `$schema`; copy the `name`, `description`, `repository`, `websiteUrl`, and `remotes` fields across if they differ.

## 2. mcp.so

Largest directory. Submit at **https://mcp.so/submit** (or the "Submit" link in the header). Paste the canonical name/description/endpoint above. It can also auto-pull from the GitHub repo — make sure `README.md` (done) and `server.json` are present.

## 3. Smithery — `smithery.ai`

Go to **https://smithery.ai** → sign in with GitHub → **Add / Deploy Server** → point it at `github.com/toolhail/toolbroker`. For a hosted remote server, choose the remote/HTTP option and give the endpoint `https://mcp.toolhail.com/mcp`. Use the canonical description.

## 4. Glama — `glama.ai/mcp`

Glama auto-indexes public GitHub repos that look like MCP servers, and lets you claim/submit at **https://glama.ai/mcp/servers** → "Add server". Point it at the repo; confirm the remote endpoint and description.

## 5. awesome-mcp-servers (GitHub PR)

Repo: **https://github.com/punkpeye/awesome-mcp-servers**. Add ToolHail under the **Aggregators** section (servers that aggregate/route to many other servers), keeping the list alphabetized. Entry line:

```markdown
- [toolhail/toolbroker](https://github.com/toolhail/toolbroker) 📇 ☁️ - ToolHail: discovery-and-payment layer for agents. `find_mcp_server` searches every major MCP registry; `call_tool` proxies and meters a call to any remote MCP server. Hosted at mcp.toolhail.com.
```

(Legend in that repo: 📇 = TypeScript/JS, ☁️ = cloud/remote service.) Fork → add the line → PR with a one-line description. Keep the PR small and follow their CONTRIBUTING checklist.

---

## Ranking, not just listing

Being listed is necessary but not sufficient — registries rank by relevance + usage + stars/reviews. To climb:
- Keep the **description keyword-honest**: it should match how agents phrase needs ("find an MCP server", "call a remote tool", "pay per call").
- Earn **GitHub stars** and real **usage** on the endpoint — both feed ranking.
- Keep listings **consistent** across registries (same name, tagline, endpoint).

## About the license field

The repo currently has no `LICENSE`. The hosted service works regardless (agents call the endpoint, they don't run your code), and none of the five submissions hard-require one. Adding a permissive license (e.g. MIT) slightly boosts credibility and some registries surface it; keeping it proprietary is fine too. It's an IP decision — left to you.
