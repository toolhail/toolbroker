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
  "guide.html",
  "llms.txt",
  "robots.txt",
  "sitemap.xml",
  "favicon.svg",
  "og.png",
  "_headers",
];

let copied = 0;
for (const f of files) {
  const src = join(here, f);
  if (existsSync(src)) {
    copyFileSync(src, join(dist, f));
    console.log("  copied", f);
    copied++;
  } else {
    console.warn("  skip (missing)", f);
  }
}
console.log(`landing build complete — ${copied} file(s) -> ${dist}`);
