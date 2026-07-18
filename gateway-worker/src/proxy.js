import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";

// SSRF guard: https-only to public hosts; blocks loopback/private/link-local ranges
// (incl. cloud metadata 169.254.169.254) so a caller-supplied URL can't make the
// worker fetch internal endpoints.
export function assertPublicHttps(raw) {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error(`refusing non-https remote (${url.protocol})`);
  const h = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isPrivate =
    h === "localhost" || h === "::1" || h.endsWith(".localhost") ||
    /^127\./.test(h) || /^0\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^(fc|fd)/.test(h);
  if (isPrivate) throw new Error(`refusing private/loopback remote host (${h})`);
  return url;
}

// Proxy a single tool call to a remote MCP server discovered via find_mcp_server.
export async function callRemote({ url, toolName, args }) {
  let safeUrl;
  try {
    safeUrl = assertPublicHttps(url);
  } catch (e) {
    return { ok: false, result: null, note: `blocked: ${e.message}` };
  }
  const client = new Client({ name: "toolhail-gateway", version: "0.2.0" }, { capabilities: {} });
  let result;
  let ok = false;
  let note = "";
  try {
    try {
      await client.connect(new StreamableHTTPClientTransport(safeUrl));
    } catch {
      await client.connect(new SSEClientTransport(safeUrl));
    }
    result = await client.callTool({ name: toolName, arguments: args || {} });
    ok = !result?.isError;
    if (!ok) note = "downstream returned isError";
  } catch (e) {
    note = e.message;
  } finally {
    try {
      await client.close();
    } catch {
      /* ignore */
    }
  }
  return { ok, result, note };
}
