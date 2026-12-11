// Self-serve API keys.
//
// Why this exists: call_tool refuses anonymous callers and tells them to "ask
// for a free key at toolhail.com" — but there was no way to ask. Any genuine
// demand hit a dead end, which made the paid path structurally unreachable
// rather than merely unused. This is the door.
//
// Design notes:
//   · Only the SHA-256 hash of a key is stored, same as auth.js reads. The
//     plaintext is shown once and never persisted anywhere.
//   · An email is required — not as a gate, but because an issued key with no
//     way to contact its owner is a dead end in the other direction.
//   · Rate limited per IP so the endpoint cannot be used to mint credentials
//     in bulk. The counter shares the key namespace under an "rl:" prefix,
//     which can never collide with a 64-char hex hash.
import { KEY_PREFIX, hashKey } from "./auth.js";
import { bump } from "./stats.js";

const MAX_KEYS_PER_IP_PER_DAY = 3;
const DAY = 86400;

const CORS = {
  "access-control-allow-origin": "https://toolhail.com",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export function corsPreflight() {
  return new Response(null, { status: 204, headers: CORS });
}

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", ...CORS } });

// Deliberately permissive: this is a typo check, not an identity check.
const looksLikeEmail = (s) => typeof s === "string" && /^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/.test(s.trim());

export async function issueKeyRequest(request, env) {
  const store = env?.TOOLHAIL_KEYS;
  if (!store) return json({ error: "Key store unavailable. Nothing was issued." }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Expected a JSON body." }, 400);
  }

  const email = String(body?.email || "").trim().toLowerCase();
  const useCase = String(body?.useCase || "").trim().slice(0, 500);
  if (!looksLikeEmail(email)) return json({ error: "That email address does not look valid." }, 400);

  // Per-IP rate limit. Read is cheap; the counter is only written on success,
  // so failed attempts cannot burn the daily KV write budget.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rlKey = `rl:${ip}`;
  let used = 0;
  try {
    used = parseInt((await store.get(rlKey)) || "0", 10) || 0;
  } catch {
    /* if the counter is unreadable, fall through rather than block a real user */
  }
  if (used >= MAX_KEYS_PER_IP_PER_DAY) {
    return json({ error: "That is a lot of keys from one place today. Email naokisato@protonmail.com if you need more." }, 429);
  }

  const raw = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const key = KEY_PREFIX + raw;
  const hash = await hashKey(key);

  const record = {
    keyId: "k_" + raw.slice(0, 8),
    label: email,
    email,
    useCase,
    plan: "free",
    source: "self-serve",
    createdAt: new Date().toISOString(),
    revoked: false,
  };

  try {
    await store.put(hash, JSON.stringify(record));
    await store.put(rlKey, String(used + 1), { expirationTtl: DAY });
  } catch (e) {
    return json({ error: "Could not issue a key right now. Nothing was created." }, 500);
  }

  // The funnel's most valuable event: someone wanted the paid path enough to
  // ask for credentials. Never log the key itself.
  try { await bump(env, "issue_key"); } catch { /* ignore */ }
  try {
    console.log(JSON.stringify({ type: "toolhail.funnel", tool: "issue_key", outcome: "issued", detail: record.keyId, host: email.split("@")[1] || "" }));
  } catch { /* ignore */ }

  return json({ key, keyId: record.keyId, plan: "free" });
}

export function keysPage() {
  const html = [
'<!doctype html><html lang="en"><head>',
'<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
'<title>Get a ToolHail API key</title>',
'<meta name="robots" content="noindex">',
'<style>',
':root{--ink:#0c0f17;--panel:#131a26;--line:#232c3d;--text:#e8edf5;--muted:#8a97ac;--gold:#e6b450;--ok:#58c9a3;',
'--mono:ui-monospace,"SF Mono","Cascadia Code",Menlo,Consolas,monospace;--sans:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}',
'*{box-sizing:border-box}body{margin:0;background:var(--ink);color:var(--text);font-family:var(--sans);line-height:1.6}',
'.wrap{max-width:620px;margin:0 auto;padding:48px 22px 80px}',
'a{color:var(--gold)}',
'.brand{font-family:var(--mono);font-weight:700;font-size:16px;text-decoration:none;color:var(--text);display:inline-block;margin-bottom:34px}',
'.brand span{color:var(--gold)}',
'h1{font-family:var(--mono);font-size:27px;letter-spacing:-.7px;margin:0 0 12px}',
'p{color:var(--muted);margin:0 0 16px}',
'label{display:block;font-family:var(--mono);font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:var(--gold);margin:20px 0 7px}',
'input,textarea{width:100%;background:#0f1520;border:1px solid var(--line);border-radius:9px;color:var(--text);padding:12px 13px;font-family:var(--sans);font-size:15px}',
'input:focus,textarea{outline:none}input:focus{border-color:var(--gold)}textarea{min-height:78px;resize:vertical}',
'button{margin-top:22px;width:100%;background:var(--gold);color:#1a140a;border:0;border-radius:9px;padding:13px;font-family:var(--mono);font-weight:700;font-size:15px;cursor:pointer}',
'button:disabled{opacity:.55;cursor:default}',
'.box{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:20px;margin-top:24px}',
'.key{font-family:var(--mono);font-size:15px;color:var(--ok);word-break:break-all;background:#0f1520;border:1px solid var(--line);border-radius:8px;padding:13px;margin:10px 0}',
'pre{font-family:var(--mono);font-size:12.5px;background:#0f1520;border:1px solid var(--line);border-radius:8px;padding:13px;overflow-x:auto;color:var(--text);white-space:pre-wrap;word-break:break-all}',
'.warn{color:var(--gold);font-size:14px}.err{color:#ff8f8f;margin-top:14px}.hide{display:none}',
'.foot{margin-top:40px;font-family:var(--mono);font-size:12.5px;color:var(--muted);border-top:1px solid var(--line);padding-top:20px}',
'</style></head><body><div class="wrap">',
'<a class="brand" href="https://toolhail.com">tool<span>hail</span></a>',
'<div id="form-view">',
'<h1>Get a free API key</h1>',
'<p>Discovery (<code>find_mcp_server</code>) is free and needs no key. A key is only required for <code>call_tool</code>, which proxies and meters a call to a discovered server.</p>',
'<p>Free while in beta. I will email you before that ever changes.</p>',
'<label for="email">Email</label>',
'<input id="email" type="email" placeholder="you@example.com" autocomplete="email">',
'<label for="useCase">What are you building? (optional)</label>',
'<textarea id="useCase" placeholder="Helps me understand what people actually point this at."></textarea>',
'<button id="go">Get my key</button>',
'<div id="err" class="err hide"></div>',
'</div>',
'<div id="done-view" class="hide">',
'<h1>Here is your key</h1>',
'<p class="warn">Copy it now — it is shown once and cannot be recovered.</p>',
'<div class="key" id="keyout"></div>',
'<div class="box"><p style="margin:0 0 9px;color:var(--text)">Add it to Claude Code:</p><pre id="cmd"></pre></div>',
'<div class="box"><p style="margin:0 0 9px;color:var(--text)">Or send it as a header:</p><pre>Authorization: Bearer YOUR_KEY</pre></div>',
'<p style="margin-top:22px">Questions, or need a higher limit? <a href="mailto:naokisato@protonmail.com">Email me</a>.</p>',
'</div>',
'<div class="foot">ToolHail &middot; <a href="https://toolhail.com">toolhail.com</a> &middot; <a href="https://toolhail.com/guide">guide</a></div>',
'</div><script>',
'var go=document.getElementById("go"),err=document.getElementById("err");',
'function fail(m){err.textContent=m;err.classList.remove("hide");go.disabled=false;go.textContent="Get my key";}',
'go.onclick=async function(){',
'  err.classList.add("hide");',
'  var email=document.getElementById("email").value.trim();',
'  var useCase=document.getElementById("useCase").value.trim();',
'  if(!email){return fail("Please enter an email address.");}',
'  go.disabled=true;go.textContent="Issuing…";',
'  try{',
'    var r=await fetch("/keys",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:email,useCase:useCase})});',
'    var d=await r.json();',
'    if(!r.ok){return fail(d.error||"Something went wrong.");}',
'    document.getElementById("keyout").textContent=d.key;',
'    document.getElementById("cmd").textContent="claude mcp add --transport http toolhail https://mcp.toolhail.com/mcp --header \\"Authorization: Bearer "+d.key+"\\"";',
'    document.getElementById("form-view").classList.add("hide");',
'    document.getElementById("done-view").classList.remove("hide");',
'  }catch(e){fail("Network error. Please try again.");}',
'};',
'</script></body></html>'
  ].join("\n");
  return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
}
