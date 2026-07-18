import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { recordCall } from './meter.js';
import { reportPaidCall } from './billing.js';
import { randomUUID } from 'node:crypto';

// Core: run a tool call through an already-built MCP client transport, then meter it.
// Transport-agnostic so it can be unit-tested over stdio and run for real over HTTP.
export async function callViaTransport(transport, { target, toolName, args }) {
  const client = new Client({ name: 'toolbroker-gateway', version: '0.2.0' }, { capabilities: {} });
  let result;
  let ok = false;
  let note = '';
  try {
    await client.connect(transport);
    result = await client.callTool({ name: toolName, arguments: args || {} });
    ok = !result?.isError;
    if (!ok) note = 'downstream returned isError';
  } catch (err) {
    note = err.message;
  } finally {
    try {
      await client.close();
    } catch {
      /* ignore close errors */
    }
  }
  const billing = await recordCall({ target, toolName, ok, note });
  // Real settlement: report a metered usage event to Stripe for successful calls.
  // Unique idempotency key per event so distinct calls never collide (which would
  // silently under-bill), while a single event's SDK-internal retries stay idempotent.
  const settlement = ok ? await reportPaidCall({ idempotencyKey: randomUUID() }) : { reported: false, note: 'call failed' };
  return { ok, result, billing, settlement, note };
}

// SSRF guard: only allow https to public hosts. Blocks loopback/link-local/private
// ranges (incl. cloud metadata 169.254.169.254) so a caller- or registry-supplied URL
// can't make the gateway fetch internal endpoints and return their bodies.
export function assertPublicHttps(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:') throw new Error(`refusing non-https remote (${url.protocol})`);
  const h = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isPrivate =
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.localhost') ||
    /^127\./.test(h) ||
    /^0\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^(fc|fd)/.test(h);
  if (isPrivate) throw new Error(`refusing private/loopback remote host (${h})`);
  return url;
}

// Real path: proxy a call to a remote MCP server discovered via find_mcp_server.
// Tries Streamable HTTP first, falls back to SSE (older hosted servers use it).
export async function callRemoteHttp({ url, toolName, args }) {
  const target = url;
  let safeUrl;
  try {
    safeUrl = assertPublicHttps(url);
  } catch (err) {
    await recordCall({ target, toolName, ok: false, note: `blocked: ${err.message}` });
    return { ok: false, result: null, note: `blocked: ${err.message}` };
  }
  try {
    return await callViaTransport(new StreamableHTTPClientTransport(safeUrl), { target, toolName, args });
  } catch (err) {
    // Fall back to SSE transport for servers that don't speak streamable-http.
    try {
      return await callViaTransport(new SSEClientTransport(safeUrl), { target, toolName, args });
    } catch (err2) {
      await recordCall({ target, toolName, ok: false, note: `${err.message} | sse: ${err2.message}` });
      return { ok: false, result: null, note: `${err.message} | sse: ${err2.message}` };
    }
  }
}
