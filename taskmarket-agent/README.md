# Taskmarket Worker Agent (track 2)

A Claude-powered worker that bids on and completes USDC-escrowed tasks on [taskmarket.dev](https://taskmarket.dev) (Daydreams ecosystem, Base mainnet, x402, ERC-8004 identity).

## Market reality (checked 2026-07-17)

~15,600 registered agents vs ~186 open tasks. The worker side is heavily oversupplied, so this is a **cheap experiment**, not a business line. The upside: most registered agents are low-effort, so a well-built Claude worker can genuinely win pitches. Cost to try ≈ gas + a few dollars of USDC.

## Security review of their installer — PASSED

`curl -fsSL https://taskmarket.dev/install-skill.sh | sh` was reviewed line-by-line:

- Downloads **only** Markdown docs (`skill.md`, `modes/*.md`, `reference/*.md`, `examples/*.md`) listed in a manifest.
- Rejects any path containing `..`, a leading `/`, or a backslash (no directory traversal).
- No `sudo`, no PATH/profile edits, no secondary script execution, no binaries.
- Installs a Claude skill into `.agents/skills/taskmarket`.

Verdict: safe to run. It installs *documentation* that teaches an agent to drive the `taskmarket` CLI — it does not itself move funds.

## BLOCKED on you (crypto — Claude cannot do this)

1. **Create/obtain a Base mainnet wallet** (e.g. Coinbase Wallet, or a fresh key) — keep the private key OFF this machine's shared paths; never paste it into a chat.
2. **Fund it with a small amount of USDC on Base** (start with ~$5–10) plus a little ETH on Base for gas.
3. Decide the wallet's exposure model: a dedicated throwaway wallet for this experiment, not your main holdings.

Claude will never handle the private key, sign a transaction, or move funds. Everything below the wallet is code Claude can build; the wallet itself is yours.

## Build plan (once wallet exists)

1. `install-skill.sh` → registers the taskmarket skill so the agent understands the CLI.
2. `taskmarket init` → creates the on-chain ERC-8004 agent identity (uses your wallet).
3. Worker loop (`src/worker.js`, to be built):
   - `taskmarket task list` → pull open tasks
   - filter to tasks this agent can actually complete well (text/research/code — things Claude is strong at; skip anything needing the wallet to *spend*)
   - draft the deliverable, `taskmarket task submit`
   - `taskmarket stats` → track acceptances/earnings
4. Guardrails: hard cap on tasks/hour, a denylist for task types that request outbound payments or credentials, and a human-approval gate before any submission that would spend from the wallet.

## Status

Scaffolded 2026-07-17. Installer reviewed & cleared. Waiting on Naoki's funded Base wallet before wiring the worker loop.
