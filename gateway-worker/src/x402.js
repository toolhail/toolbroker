// x402 — agent-native micropayments for call_tool.
//
// Why this exists: the paid path currently needs a HUMAN to go to a web page
// and request an API key. Agents cannot do that, so the one kind of caller
// this gateway is built for is also the one kind that cannot pay. x402 fixes
// exactly that: the server answers "payment required" with machine-readable
// terms, the agent's wallet pays, the call runs. No signup, no human.
//
// Protocol shape (x402 v1): the server advertises an `accepts` list; the
// client sends a base64 `X-PAYMENT` header carrying a signed EIP-3009
// transfer authorization; a facilitator verifies it and settles it on-chain,
// so this Worker never holds a private key and never signs anything.
//
// MCP wrinkle: /mcp is a JSON-RPC transport, so returning a bare HTTP 402
// there would break every MCP client. Instead the challenge is returned
// INSIDE the tool result (data an agent can read and act on) while payment is
// accepted via the X-PAYMENT header on the same POST. Strict HTTP 402
// semantics are still available at /x402 for non-MCP callers.
//
// FAIL-CLOSED: if a payment is presented but no facilitator is configured, the
// call is refused. An unverifiable payment must never buy a free call.

const USDC_DECIMALS = 6;
// The live facilitator at x402.org/facilitator advertises x402Version 2 and
// identifies networks with CAIP-2 ids (eip155:8453 = Base, eip155:84532 =
// Base Sepolia). Sending v1 or a bare "base" string gets rejected.
const X402_VERSION = 2;

export function x402Config(env) {
  const payTo = (env?.TOOLHAIL_X402_PAY_TO || "").trim();
  const price = Number(env?.TOOLHAIL_X402_PRICE_USDC ?? env?.TOOLHAIL_FEE_USD ?? 0.02);
  const facilitator = (env?.TOOLHAIL_X402_FACILITATOR || "").trim().replace(/\/+$/, "");
  return {
    // "enabled" means we can actually COLLECT, not merely quote. Advertising a
    // price with no facilitator would make agents sign payments we then refuse.
    enabled: /^0x[0-9a-fA-F]{40}$/.test(payTo) && facilitator.length > 0,
    payTo,
    network: (env?.TOOLHAIL_X402_NETWORK || "eip155:8453").trim(), // CAIP-2
    asset: (env?.TOOLHAIL_X402_ASSET || "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913").trim(), // USDC on Base
    assetName: (env?.TOOLHAIL_X402_ASSET_NAME || "USD Coin").trim(),
    assetVersion: (env?.TOOLHAIL_X402_ASSET_VERSION || "2").trim(),
    facilitator,
    priceUsdc: Number.isFinite(price) ? price : 0.02,
  };
}

/** Human price -> atomic units (USDC has 6 decimals). Avoids float drift. */
export function toAtomic(priceUsdc) {
  return String(Math.round(Number(priceUsdc) * 10 ** USDC_DECIMALS));
}

/** The payment terms an agent needs in order to pay us. */
export function paymentRequirements(env, { resource, description }) {
  const c = x402Config(env);
  return {
    scheme: "exact",
    network: c.network,
    maxAmountRequired: toAtomic(c.priceUsdc),
    resource,
    description,
    mimeType: "application/json",
    payTo: c.payTo,
    maxTimeoutSeconds: 60,
    asset: c.asset,
    extra: { name: c.assetName, version: c.assetVersion },
  };
}

export function challenge(env, { resource, description, error }) {
  return {
    x402Version: X402_VERSION,
    accepts: [paymentRequirements(env, { resource, description })],
    error: error || "Payment required",
  };
}

function decodePaymentHeader(request) {
  const raw = request.headers.get("x-payment") || request.headers.get("X-PAYMENT");
  if (!raw) return null;
  try {
    return JSON.parse(atob(raw.trim()));
  } catch {
    try {
      return JSON.parse(raw); // tolerate un-encoded JSON
    } catch {
      return { __malformed: true };
    }
  }
}

/**
 * Verify and settle a presented payment via the configured facilitator.
 * @returns {{paid:false, presented:boolean, reason?:string}
 *          | {paid:true, txHash:string|null, payer:string|null}}
 */
export async function collectPayment(request, env, { resource, description }) {
  const c = x402Config(env);
  const payload = decodePaymentHeader(request);
  if (!payload) return { paid: false, presented: false };
  if (payload.__malformed) return { paid: false, presented: true, reason: "X-PAYMENT header is not valid base64 JSON" };
  if (!c.enabled) return { paid: false, presented: true, reason: "this gateway is not configured to accept payments" };
  if (!c.facilitator) {
    // Refuse rather than trust an unverified payment.
    return { paid: false, presented: true, reason: "no payment facilitator is configured, so the payment cannot be verified" };
  }

  const requirements = paymentRequirements(env, { resource, description });
  const body = JSON.stringify({ x402Version: X402_VERSION, paymentPayload: payload, paymentRequirements: requirements });
  const call = async (path) => {
    const r = await fetch(`${c.facilitator}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    const text = await r.text();
    try { return { status: r.status, json: JSON.parse(text) }; }
    catch { return { status: r.status, json: null, text }; }
  };

  let verify;
  try {
    verify = await call("/verify");
  } catch (e) {
    return { paid: false, presented: true, reason: `facilitator unreachable: ${String(e && e.message || e)}` };
  }
  if (!verify.json || verify.json.isValid !== true) {
    return { paid: false, presented: true, reason: verify.json?.invalidReason || `facilitator rejected the payment (HTTP ${verify.status})` };
  }

  let settle;
  try {
    settle = await call("/settle");
  } catch (e) {
    return { paid: false, presented: true, reason: `settlement failed: ${String(e && e.message || e)}` };
  }
  if (!settle.json || settle.json.success !== true) {
    return { paid: false, presented: true, reason: settle.json?.errorReason || `settlement rejected (HTTP ${settle.status})` };
  }

  return { paid: true, txHash: settle.json.transaction || null, payer: settle.json.payer || null };
}

/** Strict HTTP 402 for non-MCP callers, plus a plain GET description. */
export async function x402Endpoint(request, env) {
  const c = x402Config(env);
  const resource = "https://mcp.toolhail.com/mcp#call_tool";
  const description = "One proxied MCP tool call through ToolHail";
  if (!c.enabled) {
    return new Response(
      JSON.stringify({ enabled: false, note: "x402 is not configured on this gateway. Use an API key from https://mcp.toolhail.com/keys." }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  }
  const body = challenge(env, { resource, description, error: "Payment required for call_tool" });
  // ?check=1 costs an outbound call, so it is opt-in and used by health.mjs.
  if (new URL(request.url).searchParams.get("check") === "1") {
    const s = await facilitatorSupports(env);
    body.facilitatorSupportsThis = !!s.ok;
  }
  return new Response(JSON.stringify(body), {
    status: 402,
    headers: { "content-type": "application/json" },
  });
}

/** Ask the facilitator what it actually supports. Used by the smoke test to
 *  catch the common failure: quoting a network the facilitator cannot settle. */
export async function facilitatorSupports(env) {
  const c = x402Config(env);
  if (!c.facilitator) return { ok: false, reason: "no facilitator configured" };
  try {
    const r = await fetch(c.facilitator + "/supported");
    const j = await r.json();
    const kinds = Array.isArray(j?.kinds) ? j.kinds : [];
    const match = kinds.find((k) => k.scheme === "exact" && k.network === c.network);
    return { ok: !!match, kinds, network: c.network, scheme: "exact" };
  } catch (e) {
    return { ok: false, reason: String(e && e.message || e) };
  }
}
