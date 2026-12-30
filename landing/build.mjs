// Copies the landing sources into landing/dist for the Cloudflare Pages deploy.
// Run: node landing/build.mjs   (then: wrangler pages deploy landing/dist --project-name=toolhail-landing)
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
if (!existsSync(dist)) mkdirSync(dist, { recursive: true });

// Everything that must ship to the Pages deploy root.
const files = [
  "index.html",
  "gateway.html",
  "guide.html",
  "schibsted.woff2",
  "font-licence.txt",
  "llms.txt",
  "robots.txt",
  "sitemap.xml",
  "favicon.svg",
  "og.png",
  "_headers",
  // Domain proof for the SealKeeper listing. It must stay served: SealKeeper
  // re-reads it every day, and removing it drops "Owner verified".
  ".well-known/sealkeeper-claim.txt",
  // Publisher proof for com.toolhail/* entries in the official MCP registry.
  ".well-known/mcp-registry-auth",
];

let copied = 0;
for (const f of files) {
  const src = join(here, f);
  if (existsSync(src)) {
    const out = join(dist, f);
    // f may name a nested path (e.g. ".well-known/..."), so make its parent.
    mkdirSync(dirname(out), { recursive: true });
    copyFileSync(src, out);
    console.log("  copied", f);
    copied++;
  } else {
    console.warn("  skip (missing)", f);
  }
}
console.log(`landing build complete — ${copied} file(s) -> ${dist}`);
