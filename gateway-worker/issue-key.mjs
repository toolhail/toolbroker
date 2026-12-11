// Issue a ToolHail API key. Generates a key, stores only its SHA-256 hash in KV,
// prints the key ONCE (it cannot be recovered afterwards).
// Usage: node issue-key.mjs "label for this customer" [plan]
import { execFileSync } from "node:child_process";
import { webcrypto as wc } from "node:crypto";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";

const NAMESPACE_ID = "d77b532d472740a68a449d98a94e3756";
const label = process.argv[2] || "unlabelled";
const plan = process.argv[3] || "free";

const raw = [...wc.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
const key = `th_live_${raw}`;
const digest = await wc.subtle.digest("SHA-256", new TextEncoder().encode(key));
const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");

const record = JSON.stringify({ keyId: `k_${raw.slice(0, 8)}`, label, plan, createdAt: new Date().toISOString(), revoked: false });

// The record MUST go via --path. Passing JSON as a shell argument on Windows
// strips its double quotes, which stores invalid JSON and makes every lookup
// throw (auth: lookup_failed) instead of authenticating.
const tmp = `${tmpdir()}/toolhail-key-${raw.slice(0, 8)}.json`;
writeFileSync(tmp, record, "utf8");
try {
  execFileSync("npx", ["wrangler", "kv", "key", "put", hash, `--path=${tmp}`, `--namespace-id=${NAMESPACE_ID}`, "--remote"], { stdio: "inherit", shell: true });
} finally {
  try { unlinkSync(tmp); } catch {}
}

console.log("\n==================================================");
console.log("  KEY (shown once — store it now):");
console.log(`  ${key}`);
console.log(`  label: ${label}   plan: ${plan}`);
console.log("==================================================");
