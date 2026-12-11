// ToolHail health check. Exits non-zero if anything is down, so it can be used
// by any scheduler/monitor. Run: node health.mjs
const checks = [];
const add = (name, ok, detail) => checks.push({ name, ok, detail });

async function http(url, opts = {}, ms = 20000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    const body = await r.text();
    return { status: r.status, body };
  } catch (e) {
    return { status: 0, body: String(e && e.message || e) };
  } finally {
    clearTimeout(t);
  }
}

// 1. The gateway must answer a real MCP initialize, not just return 200.
{
  const r = await http("https://mcp.toolhail.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "health", version: "0" } } }),
  });
  let ok = false, detail = `HTTP ${r.status}`;
  try {
    const b = JSON.parse(r.body);
    ok = r.status === 200 && b?.result?.serverInfo?.name === "toolhail";
    if (ok) detail = `HTTP 200, v${b.result.serverInfo.version}`;
    else detail = `HTTP ${r.status} ${r.body.slice(0, 80)}`;
  } catch { detail = `HTTP ${r.status} ${r.body.slice(0, 80)}`; }
  add("gateway  mcp.toolhail.com/mcp", ok, detail);
}

// 2. Discovery must actually return servers — a gateway that answers but finds
//    nothing is useless, and that failure is silent without this check.
{
  const r = await http("https://mcp.toolhail.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "find_mcp_server", arguments: { query: "send messages to slack", maxResults: 1 } } }),
  }, 45000);
  let ok = false, detail = `HTTP ${r.status}`;
  try {
    const b = JSON.parse(r.body);
    const txt = b?.result?.content?.[0]?.text || "";
    ok = /^Top \d+ of/.test(txt);
    detail = ok ? txt.split("\n")[0] : `no results: ${txt.slice(0, 70) || r.body.slice(0, 70)}`;
  } catch { detail = `HTTP ${r.status} ${r.body.slice(0, 70)}`; }
  add("discovery  find_mcp_server", ok, detail);
}

// 3. The paid tool must stay CLOSED to anonymous callers.
{
  const r = await http("https://mcp.toolhail.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", "x-toolhail-selfcheck": "1" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "call_tool", arguments: { url: "https://example.com/mcp", toolName: "get_weather" } } }),
  });
  let ok = false, detail = "";
  try {
    const b = JSON.parse(r.body);
    const txt = b?.result?.content?.[0]?.text || "";
    ok = b?.result?.isError === true && /API key/.test(txt);
    detail = ok ? "anonymous call refused (correct)" : `NOT GATED: ${txt.slice(0, 70)}`;
  } catch { detail = `HTTP ${r.status}`; }
  add("auth gate  call_tool", ok, detail);
}

// 4/5. Public site and the private dashboard's auth gate.
{
  const r = await http("https://toolhail.com/");
  add("site  toolhail.com", r.status === 200, `HTTP ${r.status}`);
}
{
  const r = await http("https://app.toolhail.com/");
  add("dashboard gate  app.toolhail.com", r.status === 401, `HTTP ${r.status} (401 expected)`);
}

// 6. x402: if payments are advertised, the facilitator must actually support
//    the network we quote. Mismatched config fails silently otherwise.
{
  const r = await http("https://mcp.toolhail.com/x402?check=1", {}, 30000);
  let ok = false, detail = "";
  try {
    const b = JSON.parse(r.body);
    if (b.enabled === false) { ok = true; detail = "not configured (API keys only)"; }
    else if (r.status === 402) {
      const a = (b.accepts || [])[0] || {};
      ok = b.facilitatorSupportsThis === true;
      detail = ok
        ? `quoting ${a.maxAmountRequired} on ${a.network}, facilitator can settle it`
        : `MISMATCH: quoting ${a.network} but the facilitator cannot settle it`;
    } else detail = `unexpected HTTP ${r.status}`;
  } catch { detail = `HTTP ${r.status} ${r.body.slice(0, 60)}`; }
  add("x402  payment config", ok, detail);
}

const bad = checks.filter((c) => !c.ok);
console.log(`ToolHail health — ${new Date().toISOString()}`);
for (const c of checks) console.log(`  ${c.ok ? "OK  " : "DOWN"}  ${c.name.padEnd(30)} ${c.detail}`);
console.log(bad.length ? `\n${bad.length} CHECK(S) FAILING` : "\nall clear");
process.exit(bad.length ? 1 : 0);
