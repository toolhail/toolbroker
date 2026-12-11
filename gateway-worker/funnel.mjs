// Read the demand counters out of KV. Answers one question: has anyone
// actually tried to use the paid path, or is the traffic all noise?
// Usage: node funnel.mjs
import { execFileSync } from "node:child_process";

const NS = "d77b532d472740a68a449d98a94e3756";
const run = (args) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", shell: true, stdio: ["ignore", "pipe", "ignore"] });

let names = [];
try {
  names = JSON.parse(run(["kv", "key", "list", `--namespace-id=${NS}`, "--remote"])).map((k) => k.name);
} catch (e) {
  console.error("Could not list KV (is `wrangler login` current?)");
  process.exit(2);
}

const stats = names.filter((n) => n.startsWith("stat:"));
const activeKeys = names.filter((n) => /^[0-9a-f]{64}$/.test(n));

const get = (k) => { try { return run(["kv", "key", "get", k, `--namespace-id=${NS}`, "--remote"]).trim(); } catch { return "?"; } };

console.log("\nToolHail demand funnel —", new Date().toISOString().slice(0, 16).replace("T", " "));
console.log("-".repeat(58));

if (!stats.length) {
  console.log("  no counter data yet (none of the tracked events have fired)");
} else {
  const totals = stats.filter((s) => s.endsWith(":total")).sort();
  const daily = stats.filter((s) => !s.endsWith(":total")).sort();
  console.log("  TOTALS (since counters went in):");
  for (const t of totals) console.log(`    ${t.replace("stat:", "").replace(":total", "").padEnd(16)} ${get(t)}`);
  if (daily.length) {
    console.log("\n  BY DAY:");
    for (const d of daily.slice(-14)) console.log(`    ${d.replace("stat:", "").padEnd(28)} ${get(d)}`);
  }
}

console.log(`\n  API keys stored: ${activeKeys.length}`);
console.log("-".repeat(58));
console.log(`  issue_key   = someone wanted the paid path enough to get credentials`);
console.log(`  missing_key = an agent called call_tool and was asked to pay`);
console.log(`  paid_call   = a call that actually went through a paying caller`);
console.log("\n  If issue_key and missing_key are both ~0 after a week, the traffic");
console.log("  is bots and no pricing model fixes that — it's a distribution problem.\n");
