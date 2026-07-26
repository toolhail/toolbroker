#!/usr/bin/env node
// Mint a ToolHail API key for a caller.
//
//   node scripts/mint-key.mjs "Alice @ acme.com"
//   node scripts/mint-key.mjs "Bob" --revoke th_live_xxxxx
//
// The plaintext key is printed ONCE and never stored — only its SHA-256 hash
// goes into KV, so a dump of the namespace yields nothing usable. If the caller
// loses the key, mint a new one and revoke the old.
//
// Requires wrangler to be logged in (same account as the worker).

import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BINDING = "TOOLHAIL_KEYS";
const PREFIX = "th_live_";

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

function kvPut(id, value) {
  // Pass the value via --path, NOT as an argv string. On Windows the shell
  // strips the double quotes out of inline JSON, which silently writes
  // `{keyId:k_abc,...}` — unparseable, so every auth lookup then fails closed.
  const tmp = join(tmpdir(), `toolhail-key-${Date.now()}.json`);
  writeFileSync(tmp, JSON.stringify(value), "utf8");
  try {
    // --remote so it writes the real namespace, not a local simulation.
    execFileSync(
      "npx",
      ["--yes", "wrangler@latest", "kv", "key", "put", id, `--path=${tmp}`, `--binding=${BINDING}`, "--remote"],
      { stdio: ["ignore", "inherit", "inherit"], shell: process.platform === "win32" }
    );
  } finally {
    try { unlinkSync(tmp); } catch { /* best effort */ }
  }
}

const args = process.argv.slice(2);
const revokeIdx = args.indexOf("--revoke");

if (revokeIdx !== -1) {
  const key = args[revokeIdx + 1];
  if (!key || !key.startsWith(PREFIX)) {
    console.error(`Usage: node scripts/mint-key.mjs --revoke ${PREFIX}...`);
    process.exit(1);
  }
  kvPut(sha256(key), { revoked: true, revokedAt: new Date().toISOString() });
  console.log(`\n🚫 Revoked ${key.slice(0, PREFIX.length + 6)}… — further call_tool requests with it are refused.\n`);
  process.exit(0);
}

const label = args.filter((a) => !a.startsWith("--")).join(" ").trim();
if (!label) {
  console.error('Usage: node scripts/mint-key.mjs "Who this key is for"');
  process.exit(1);
}

const key = PREFIX + randomBytes(24).toString("hex");
const keyId = "k_" + randomBytes(4).toString("hex");

kvPut(sha256(key), {
  keyId,
  label,
  plan: "free",
  revoked: false,
  createdAt: new Date().toISOString(),
});

console.log(`
✅ Key minted for: ${label}   (id ${keyId}, plan free)

   ${key}

   ^ Send this to them now — it is NOT recoverable. Only its hash is stored.

   Their setup command:

   claude mcp add --transport http toolhail https://mcp.toolhail.com/mcp \\
     --header "Authorization: Bearer ${key}"

   Discovery (find_mcp_server) stays free and needs no key; this gates call_tool.
   Revoke later with:  node scripts/mint-key.mjs --revoke ${key}
`);
