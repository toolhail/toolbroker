// API-key gate for paid tools.
//
// Why this exists: before it, /mcp was open to the world and `call_tool` would
// proxy an arbitrary outbound HTTPS request for anyone who asked, billing
// nobody. That is both un-monetizable (you cannot charge a caller you cannot
// identify) and an abuse liability (a free relay on our account).
//
// Design notes:
//   · Keys are stored as SHA-256 HASHES, never in plaintext. A dump of the KV
//     namespace therefore yields no usable credentials.
//   · Only `call_tool` is gated. `find_mcp_server` stays free and anonymous on
//     purpose — free discovery is the acquisition loop, and gating it would
//     close the funnel to buy nothing.
//   · Failure is closed for paid calls but the reason is returned to the agent
//     in plain language, so the agent can tell its human how to get a key
//     instead of surfacing an opaque transport error.

export const KEY_PREFIX = "th_live_";

/** SHA-256 hex of a key — the KV lookup id. */
export async function hashKey(key) {
  const data = new TextEncoder().encode(key);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Pull a bearer token off the request. Header only — never a tool argument,
 *  which would put the secret into the agent's transcript and our logs. */
export function extractKey(request) {
  const raw = request.headers.get("authorization") || request.headers.get("Authorization") || "";
  const m = raw.match(/^Bearer\s+(\S+)$/i);
  if (m) return m[1];
  // Some MCP clients cannot set Authorization; allow an explicit alternative.
  return request.headers.get("x-toolhail-key") || null;
}

/**
 * Resolve a request to a caller.
 * @returns {{ok: true, keyId: string, label: string, plan: string}
 *          | {ok: false, code: string, message: string}}
 */
export async function authorize(request, env) {
  const store = env?.TOOLHAIL_KEYS;
  if (!store) {
    // Fail CLOSED. An unconfigured key store must never silently re-open the
    // proxy to the whole internet.
    return { ok: false, code: "server_misconfigured", message: "The gateway key store is unavailable, so paid calls are refused. Nothing was executed or billed." };
  }

  const key = extractKey(request);
  if (!key) {
    return {
      ok: false,
      code: "missing_key",
      message:
        "call_tool is paid and this call carried neither a payment nor a key. " +
        "find_mcp_server (discovery) and preflight (check a call without making it) are both free and need no key.\n" +
        "1. Pay per call with x402 — send a signed USDC payment in an X-PAYMENT header. No key, no sign-up, no human needed. The terms follow below.\n" +
        "2. Or use an API key — get one at https://mcp.toolhail.com/keys and send it as an Authorization: Bearer header, e.g.\n" +
        '     claude mcp add --transport http toolhail https://mcp.toolhail.com/mcp --header "Authorization: Bearer th_live_..."',
    };
  }
  if (!key.startsWith(KEY_PREFIX)) {
    return { ok: false, code: "malformed_key", message: `That does not look like a ToolHail key (expected a ${KEY_PREFIX}… value). Nothing executed or billed.` };
  }

  let record;
  try {
    record = await store.get(await hashKey(key), { type: "json" });
  } catch (e) {
    return { ok: false, code: "lookup_failed", message: "Could not verify the API key right now. Nothing executed or billed." };
  }
  if (!record) {
    return { ok: false, code: "unknown_key", message: "That ToolHail API key is not recognised. Nothing executed or billed." };
  }
  if (record.revoked) {
    return { ok: false, code: "revoked_key", message: "That ToolHail API key has been revoked. Nothing executed or billed." };
  }

  return { ok: true, keyId: record.keyId || "unknown", label: record.label || "", plan: record.plan || "free" };
}

/**
 * A JSON-RPC reply that MCP clients hand to the agent as a tool result rather
 * than throwing. The agent can then read the instructions and relay them.
 */
export function refusalResponse(id, reason) {
  const body = {
    jsonrpc: "2.0",
    id: id ?? null,
    result: {
      isError: true,
      content: [{ type: "text", text: `ToolHail: ${reason.message}` }, { type: "text", text: JSON.stringify({ receipt: { outcome: "refused", gate: `auth: ${reason.code}`, priceUsd: 0, billed: false } }) }],
    },
  };
  return new Response(JSON.stringify(body), {
    status: 200, // a tool-level refusal, not a transport failure
    headers: { "content-type": "application/json" },
  });
}
