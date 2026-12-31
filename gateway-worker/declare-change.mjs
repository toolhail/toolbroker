// Tell SealKeeper that the MCP tool definitions it just read are ours.
//
// SealKeeper reads the listing's tool definitions and pay-to wallet. When they
// change and nobody confirms it, the Service SEAL is withheld and an email goes
// out. A declaration confirms every unconfirmed change at once and stays open
// for 48 hours, so a deploy that changes definitions never trips the hold.
//
// Runs automatically after `npm run deploy` (npm's postdeploy hook). It does
// NOT run after a bare `npx wrangler deploy` — use the npm script.
//
// The key is read from SEALKEEPER_API_KEY and never printed. Create one at
// https://sealkeeper.run/me/account#api-keys-section (it starts sk_live_).
// Without the variable set this exits 0 so it can never fail a deploy.

const LISTING = "toolhail.com/mcp-toolhail-com"; // <domain>/<name> from the listing URL
const ENDPOINT = `https://api.sealkeeper.run/v1/me/listed/${LISTING}/changes/declare`;

// A .env beside this script works too, and is the tidier place for it: the key
// then exists in one gitignored file instead of in every process this user
// runs. Node reads .env natively, no dependency. Missing file is fine.
try {
  process.loadEnvFile?.(new URL(".env", import.meta.url));
} catch {
  /* no .env, or Node older than 20.12 - fall through to the environment */
}

const key = process.env.SEALKEEPER_API_KEY;
if (!key) {
  console.log(
    "sealkeeper: SEALKEEPER_API_KEY not set, skipping the change declaration.\n" +
      "            The SEAL may be held until the change is confirmed on the dashboard.\n" +
      "            Key: https://sealkeeper.run/me/account#api-keys-section"
  );
  process.exit(0);
}

const res = await fetch(ENDPOINT, {
  method: "POST",
  headers: { authorization: `Bearer ${key}` },
});
const text = await res.text();

if (!res.ok) {
  // 404 means the listing is not ours (wrong domain/name, or the key's account
  // does not own it). Loud, but still not fatal to a deploy that already landed.
  console.error(`sealkeeper: declare failed (HTTP ${res.status}): ${text}`);
  process.exit(res.status === 404 ? 1 : 0);
}

let out = text;
try {
  const j = JSON.parse(text);
  out = `confirmed ${j.confirmed} change(s); declaration open until ${j.openUntil}`;
} catch { /* print the raw body */ }
console.log(`sealkeeper: ${out}`);
