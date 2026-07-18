#!/usr/bin/env node
// Taskmarket worker orchestration.
//
// SAFETY MODEL (non-negotiable):
//  - This script NEVER handles your private key. The `taskmarket` CLI owns the
//    key (you imported it via `taskmarket wallet import`). We only shell out to
//    the CLI, which signs on its own.
//  - Money-moving / irreversible CLI verbs are HARD-GATED: this script will
//    never run them without an explicit, interactive human "yes" per action.
//  - Read verbs (list/get/address/balance) are allowed to run non-interactively.
//
// Verbs classified as money-moving (require approval):
//    task claim, task pitch, task submit, task proof, deposit,
//    wallet set-withdrawal-address, and anything not on the read allowlist.
//
// NOTE: The exact CLI flags/JSON shape below are written to the documented
// interface and must be verified against the installed CLI on first run
// (search for TODO-VERIFY).

import { spawnSync } from 'node:child_process';
import readline from 'node:readline';

const READ_VERBS = new Set(['task list', 'task get', 'address', 'wallet balance']);

// Task types this worker is willing to attempt (Claude is strong here).
const GOOD_TAG = /(text|write|writing|research|summar|translat|code|review|data|analysis|classify|extract)/i;
// Task signals we refuse outright.
const REFUSE = /(private key|seed|password|credential|secret|login|kyc|deposit to|send funds|transfer to|withdraw|onchain payment|buy|purchase|physical|ship|call this number|execute|run this)/i;
// Strip control/ANSI chars from untrusted task text before printing to a terminal.
const clean = (s) => String(s ?? '').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');

function runCli(args, { allowMoneyMove = false } = {}) {
  // Exact-verb match only (single-token verbs must be whole-string reads).
  const verb = `${args[0] ?? ''} ${args[1] ?? ''}`.trim();
  const isRead = READ_VERBS.has(verb) || (args.length === 1 && READ_VERBS.has(args[0]));
  if (!isRead && !allowMoneyMove) {
    throw new Error(`Refused to run non-read verb "${verb}" without explicit approval.`);
  }
  const res = spawnSync('taskmarket', args, { encoding: 'utf8' });
  if (res.error) throw new Error(`taskmarket CLI not found or failed: ${res.error.message}`);
  if (res.status !== 0) throw new Error(`taskmarket ${args.join(' ')} exited ${res.status}: ${res.stderr}`);
  return res.stdout;
}

function listOpenTasks() {
  // TODO-VERIFY: confirm `--json` and the field names against the installed CLI.
  const out = runCli(['task', 'list', '--status', 'open', '--json']);
  const data = JSON.parse(out);
  return Array.isArray(data) ? data : data.tasks ?? [];
}

function evaluate(task) {
  const blob = `${task.description ?? ''} ${(task.tags ?? []).join(' ')}`;
  if (REFUSE.test(blob)) return { fit: false, reason: 'matches refuse-list (money/secrets/real-world)' };
  if (!GOOD_TAG.test(blob)) return { fit: false, reason: 'not a text/research/code task' };
  return { fit: true, reason: 'text/research/code task within Claude capability' };
}

async function confirm(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((r) => rl.question(`${question} (type "yes" to proceed) `, r));
  rl.close();
  return answer.trim().toLowerCase() === 'yes';
}

async function main() {
  const mode = process.argv[2] || 'scan';

  if (mode === 'scan' || mode === 'dry-run') {
    const tasks = listOpenTasks();
    const ranked = tasks
      .map((t) => ({ task: t, ...evaluate(t) }))
      .sort((a, b) => Number(b.fit) - Number(a.fit));
    console.log(`\n${tasks.length} open tasks; ${ranked.filter((r) => r.fit).length} look doable:\n`);
    for (const r of ranked) {
      const flag = r.fit ? '[OK]' : '[skip]';
      // clean(): task text is untrusted — never let it emit raw control/ANSI to the terminal.
      console.log(`${flag} [${clean(r.task.mode)}] reward ${r.task.reward} — ${clean(r.task.description).slice(0, 80)}`);
      console.log(`     ${r.reason}`);
    }
    if (mode === 'dry-run') {
      console.log('\n(dry-run) A real run would draft deliverables for the doable tasks and STOP for your approval before any claim/submit.');
    }
    return;
  }

  if (mode === 'work') {
    // Intentionally not auto-executing money moves. Each doable task requires:
    //   1. draft the deliverable (LLM step — to wire up),
    //   2. show it to you,
    //   3. await confirm() === true,
    //   4. only then runCli([...], { allowMoneyMove: true }).
    console.log('The approval-gated work loop is a stub until the CLI is installed and verified.');
    console.log('Example gate:');
    const ok = await confirm('Would claim + submit task #EXAMPLE for its reward.');
    console.log(ok ? 'approved (would run claim/submit)' : 'declined (nothing run)');
    return;
  }

  console.log('usage: node src/worker.js [scan|dry-run|work]');
}

main().catch((e) => {
  console.error('ERROR:', e.message);
  process.exit(1);
});
