import worker from "file:///C:/Users/oleo/Desktop/toolbroker/gateway-worker/src/index.js";

const env = {
  TOOLHAIL_FEE_USD: "0.02",
  TOOLHAIL_ARG_LIMITS: '{"__arglimit_selftest":{"amount":{"max":100}}}',
  // Mock KV: any hashed key resolves to a valid record.
  TOOLHAIL_KEYS: { get: async () => ({ keyId: "k_test", label: "test", plan: "free" }) },
};

function post(body, headers = {}) {
  return new Request("https://mcp.toolhail.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
const KEY = { authorization: "Bearer th_live_testkey" };

let pass = 0, fail = 0;
function check(name, cond, detail = "") {
  if (cond) { pass++; console.log(`  OK   ${name}`); }
  else { fail++; console.log(`  FAIL ${name} ${detail}`); }
}
async function json(res) { const t = await res.text(); try { return JSON.parse(t); } catch { return t; } }

console.log("\n--- protocol ---");
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "t", version: "0" } } }), env, {});
  const b = await json(r);
  check("initialize 200", r.status === 200, `got ${r.status}`);
  check("echoes client protocolVersion", b?.result?.protocolVersion === "2024-11-05", JSON.stringify(b?.result?.protocolVersion));
  check("serverInfo name/version", b?.result?.serverInfo?.name === "toolhail" && b?.result?.serverInfo?.version === "0.8.0", JSON.stringify(b?.result?.serverInfo));
  check("advertises tools capability", !!b?.result?.capabilities?.tools);
}
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", method: "notifications/initialized" }), env, {});
  check("notification -> 202 no body", r.status === 202);
}
{
  const r = await worker.fetch(new Request("https://mcp.toolhail.com/mcp", { method: "GET" }), env, {});
  check("GET /mcp -> 405", r.status === 405, `got ${r.status}`);
}
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 9, method: "ping" }), env, {});
  const b = await json(r);
  check("ping ok", !!b?.result);
}

console.log("\n--- tools/list ---");
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), env, {});
  const b = await json(r);
  const names = (b?.result?.tools || []).map((t) => t.name);
  check("three tools", names.length === 3, names.join(","));
  check("find_mcp_server + preflight + call_tool", names.includes("find_mcp_server") && names.includes("preflight") && names.includes("call_tool"));
  const pf = (b?.result?.tools || []).find((t) => t.name === "preflight");
  check("preflight requires toolName only", JSON.stringify(pf?.inputSchema?.required) === '["toolName"]', JSON.stringify(pf?.inputSchema?.required));
  check("preflight advertises itself as free", /free/i.test(pf?.description || ""), (pf?.description || "").slice(0, 60));
  const ct = (b?.result?.tools || []).find((t) => t.name === "call_tool");
  check("call_tool advertises allowWrite", !!ct?.inputSchema?.properties?.allowWrite);
  check("call_tool advertises maxSpendUsd", !!ct?.inputSchema?.properties?.maxSpendUsd);
  check("call_tool requires url+toolName", JSON.stringify(ct?.inputSchema?.required) === '["url","toolName"]', JSON.stringify(ct?.inputSchema?.required));
  check("call_tool names x402 before the key", /x402[\s\S]*th_live_/.test(ct?.description || ""), (ct?.description || "").slice(0, 70));
}

console.log("\n--- auth gate (paid tool) ---");
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "call_tool", arguments: { url: "https://example.com/mcp", toolName: "get_weather" } } }), env, {});
  const b = await json(r);
  const txt = b?.result?.content?.[0]?.text || "";
  check("no key -> refused", b?.result?.isError === true && /neither a payment nor a key/.test(txt), txt.slice(0, 80));
  // The agent-payable route must come before the human sign-up link, or an
  // agent reads "go and get a key" and gives up on a call it could have paid.
  const idxX402 = txt.indexOf("x402");
  const idxKeys = txt.indexOf("mcp.toolhail.com/keys");
  check("x402 offered before the key page", idxX402 > -1 && idxKeys > -1 && idxX402 < idxKeys, `x402@${idxX402} keys@${idxKeys}`);
}
{
  // find_mcp_server must stay free/anonymous — no key, must NOT hit the auth gate.
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "find_mcp_server", arguments: {} } }), env, {});
  const b = await json(r);
  const txt = b?.result?.content?.[0]?.text || "";
  check("discovery needs no key", !/API key/.test(txt), txt.slice(0, 80));
  check("empty query -> arg error not crash", b?.result?.isError === true && /query/.test(txt), txt.slice(0, 80));
}

console.log("\n--- preflight (free, keyless, executes nothing) ---");
{
  // No key, no payment: must NOT hit the auth gate at all.
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 20, method: "tools/call", params: { name: "preflight", arguments: { url: "https://example.com/mcp", toolName: "send_message" } } }), env, {});
  const b = await json(r);
  const txt = (b?.result?.content || []).map((c) => c.text).join(" ");
  check("preflight needs no key", !/neither a payment nor a key/.test(txt), txt.slice(0, 80));
  check("preflight predicts the write refusal", /WOULD REFUSE/.test(txt), txt.slice(0, 90));
  const rec = JSON.parse((b?.result?.content || []).slice(-1)[0].text).receipt;
  check("preflight receipt is a dry run", rec.dryRun === true && rec.billed === false && rec.priceUsd === 0, JSON.stringify(rec));
  check("preflight outcome would-refuse", rec.outcome === "would-refuse", rec.outcome);
  check("preflight names the gate", rec.gate === "denied: unconfirmed write", rec.gate);
  // A refusal is a successful preflight, not an error.
  check("preflight refusal is not isError", b?.result?.isError === false, String(b?.result?.isError));
}
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 21, method: "tools/call", params: { name: "preflight", arguments: { toolName: "get_weather" } } }), env, {});
  const b = await json(r);
  const rec = JSON.parse((b?.result?.content || []).slice(-1)[0].text).receipt;
  check("preflight allows a read", rec.outcome === "would-allow" && rec.gate === "allowed", JSON.stringify(rec));
  check("preflight works without a url", rec.server === "unknown", rec.server);
}
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 22, method: "tools/call", params: { name: "preflight", arguments: { toolName: "__arglimit_selftest", args: { amount: 999 } } } }), env, {});
  const b = await json(r);
  const rec = JSON.parse((b?.result?.content || []).slice(-1)[0].text).receipt;
  check("preflight catches an arg ceiling", rec.outcome === "would-refuse" && rec.gate === "denied: arg limit", JSON.stringify(rec));
}
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 23, method: "tools/call", params: { name: "preflight", arguments: {} } }), env, {});
  const b = await json(r);
  const txt = (b?.result?.content || []).map((c) => c.text).join(" ");
  check("preflight without toolName -> arg error not crash", b?.result?.isError === true && /toolName/.test(txt), txt.slice(0, 80));
}

console.log("\n--- guards still fire (no network reached) ---");
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "call_tool", arguments: { url: "https://example.com/mcp", toolName: "send_message" } } }, KEY), env, {});
  const b = await json(r);
  const txt = b?.result?.content?.[0]?.text || "";
  check("write default-deny", /POLICY REFUSAL/.test(txt) && /looks like a write/.test(txt), txt.slice(0, 100));
}
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "call_tool", arguments: { url: "https://example.com/mcp", toolName: "__arglimit_selftest", args: { amount: 999 } } } }, KEY), env, {});
  const b = await json(r);
  const txt = b?.result?.content?.[0]?.text || "";
  const rec = JSON.parse(b?.result?.content?.[1]?.text || "{}").receipt || {};
  check("arg ceiling over-limit refused", /exceeds max 100/.test(txt), txt.slice(0, 100));
  check("refusal flagged policy:true", rec.policy === true);
  check("nothing billed", rec.billed === false && rec.priceUsd === 0);
}
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "call_tool", arguments: { url: "https://example.com/mcp", toolName: "noop", maxSpendUsd: 0 } } }, KEY), env, {});
  const b = await json(r);
  const txt = b?.result?.content?.[0]?.text || "";
  check("spend cap refused", /exceeds maxSpendUsd/.test(txt), txt.slice(0, 100));
}
{
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "nope", arguments: {} } }, KEY), env, {});
  const b = await json(r);
  check("unknown tool -> jsonrpc error", b?.error?.code === -32602, JSON.stringify(b?.error));
}
{
  const r = await worker.fetch(post([{ jsonrpc: "2.0", id: 20, method: "ping" }, { jsonrpc: "2.0", id: 21, method: "tools/list" }]), env, {});
  const b = await json(r);
  check("batch returns array of 2", Array.isArray(b) && b.length === 2, JSON.stringify(b).slice(0, 80));
}

console.log("\n--- x402 v2 headers (CDP Agentic Market indexing) ---");
{
  // The live worker pins these; the suite needs them to reach the paid path.
  const xenv = {
    ...env,
    TOOLHAIL_X402_PAY_TO: "0xe4F1508B35168E76a84Ad3BAa4968Ef7c2D36890",
    TOOLHAIL_X402_FACILITATOR: "https://www.x402.org/facilitator",
    TOOLHAIL_X402_NETWORK: "eip155:84532",
    TOOLHAIL_X402_ASSET: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  };
  const r = await worker.fetch(new Request("https://mcp.toolhail.com/x402", { method: "GET" }), xenv, {});
  check("/x402 returns 402", r.status === 402, `got ${r.status}`);
  const hdr = r.headers.get("payment-required");
  check("PAYMENT-REQUIRED header present", !!hdr);
  let decoded = null;
  try { decoded = JSON.parse(Buffer.from(hdr || "", "base64").toString("utf8")); } catch {}
  check("header decodes to x402Version 2", decoded?.x402Version === 2, JSON.stringify(decoded || null).slice(0, 60));
  check("header carries a payTo address", /^0x[0-9a-fA-F]{40}$/.test(decoded?.accepts?.[0]?.payTo || ""), String(decoded?.accepts?.[0]?.payTo));
  check("header is exposed cross-origin", (r.headers.get("access-control-expose-headers") || "").includes("payment-required"));
  // The header is v2, the body stays v1 on purpose: v1 clients and the
  // facilitator both still read the old shape.
  check("header amount is atomic digits", /^[0-9]+$/.test(decoded?.accepts?.[0]?.amount || ""), String(decoded?.accepts?.[0]?.amount));
  check("header has no v1 maxAmountRequired", decoded?.accepts?.[0]?.maxAmountRequired === undefined);
  check("header has a top-level resource.url", /^https:\/\//.test(decoded?.resource?.url || ""), String(decoded?.resource?.url));
  check("resource.url carries no #fragment", !(decoded?.resource?.url || "").includes("#"), String(decoded?.resource?.url));
  const bz = decoded?.extensions?.bazaar;
  check("bazaar extension present", !!bz);
  check("bazaar input is the mcp variant", bz?.info?.input?.type === "mcp" && bz?.info?.input?.toolName === "call_tool", JSON.stringify(bz?.info?.input?.type));
  check("bazaar advertises the real inputSchema", !!bz?.info?.input?.inputSchema?.properties?.toolName, JSON.stringify(Object.keys(bz?.info?.input?.inputSchema?.properties || {})));
  check("bazaar.schema present", !!bz?.schema?.$schema);
  const body = await json(r);
  check("body stays v1 for old clients", typeof body?.accepts?.[0]?.maxAmountRequired === "string", String(body?.accepts?.[0]?.maxAmountRequired));
}
{
  // A v2 client sends PAYMENT-SIGNATURE. If that header were ignored, the
  // refusal would read "neither a payment nor a key" - i.e. never seen.
  const xenv = { ...env, TOOLHAIL_X402_PAY_TO: "0xe4F1508B35168E76a84Ad3BAa4968Ef7c2D36890", TOOLHAIL_X402_FACILITATOR: "https://www.x402.org/facilitator" };
  const r = await worker.fetch(post({ jsonrpc: "2.0", id: 30, method: "tools/call", params: { name: "call_tool", arguments: { url: "https://example.com/mcp", toolName: "noop" } } }, { "payment-signature": "not-base64!!" }), xenv, {});
  const txt = JSON.stringify(await json(r));
  check("PAYMENT-SIGNATURE is read, not ignored", !/neither a payment nor a key/.test(txt), txt.slice(0, 90));
  check("malformed payment is named as such", /not valid base64 JSON/.test(txt), txt.slice(0, 90));
}

console.log(`\n==== ${pass} passed, ${fail} failed ====`);
process.exit(fail ? 1 : 0);
