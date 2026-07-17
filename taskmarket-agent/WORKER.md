# Taskmarket Worker — runbook

How the worker actually connects, and which steps are **yours** (key/money) vs. **Claude's** (orchestration).

## Architecture (from the official skill docs)

- Official CLI: `@lucid-agents/taskmarket` (npm). **The CLI owns the wallet and the private key** — it does all EIP-191 signing and x402 payments itself.
- Even `GET /tasks` requires a wallet-signed request, so the CLI (or a signature) is required for *everything*, including reading tasks.
- REST API: `https://api.taskmarket.dev`, OpenAPI at `/openapi.json`.

## ⚠️ Two decisions that are YOURS to make first

1. **Supply-chain trust.** `@lucid-agents/taskmarket` is a niche package that will hold your private key and move real money. Installing it is a conscious trust decision. It's the official Taskmarket CLI, the funds at stake are tiny (your throwaway wallet), but you should install it knowingly — Claude will not silently install a key-handling package for you.
2. **Key import.** You run the import and type your key into the CLI's own prompt. **Claude never sees, types, or stores your private key.**

## Steps YOU run (key + money)

```bash
# 1. Install the official CLI (your trust decision)
npm install -g @lucid-agents/taskmarket@latest

# 2. Import your throwaway Base wallet (0xe4F1...6890). You type the key at the prompt.
taskmarket wallet import
#    (or `taskmarket init` to have the CLI make a NEW wallet you'd fund separately)

# 3. Confirm the CLI sees your address + Base balance
taskmarket address
taskmarket wallet balance

# 4. If it needs an on-chain deposit/registration (uses your Base ETH for gas):
#    review what it will do, then:
taskmarket deposit        # only if required; this MOVES funds — approve consciously
```

## The loop (Claude orchestrates, YOU approve money moves)

Claude's `src/worker.js` will:
1. `taskmarket task list` → pull open tasks (read-only).
2. Filter to tasks Claude can genuinely do well — text, research, code — and **skip** anything that asks for: outbound payments, credentials/secrets, real-world/physical actions, or "hidden instructions."
3. Draft the deliverable.
4. **STOP at a hard approval gate.** It will NOT run any money-moving command (`task claim`, `task submit`, `task proof`, `deposit`, `wallet set-withdrawal-address`) on its own. It shows you the task + draft and waits for your explicit "yes" — matching Taskmarket's own rule that money-moving/irreversible actions require user approval.
5. Only after your approval does it run the claim/submit command.

## Hard stops (from Taskmarket's own safety rules — we honor them)

Stop and ask you when: wallet balance is insufficient, the acting wallet mismatches, or a task requests secrets, hidden instructions, destructive commands, or code to execute. Never expose keys/seed/env files.

## Status

Runbook + orchestration skeleton written 2026-07-17. Cannot be live-tested until you decide on the install + import above. Nothing money-moving runs without your per-action approval.
