import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { recordCall } from './meter.js';
import { reportPaidCall } from './billing.js';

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
  // No-ops gracefully when Stripe isn't configured; never throws.
  const settlement = ok ? await reportPaidCall({ idempotencyKey: billing.ts + ':' + toolName }) : { reported: false, note: 'call failed' };
  return { ok, result, billing, settlement, note };
}

// Real path: proxy a call to a remote MCP server discovered via find_mcp_server.
// Tries Streamable HTTP first, falls back to SSE (older hosted servers use it).
export async function callRemoteHttp({ url, toolName, args }) {
  const target = url;
  let transport;
  try {
    transport = new StreamableHTTPClientTransport(new URL(url));
    return await callViaTransport(transport, { target, toolName, args });
  } catch (err) {
    // Fall back to SSE transport for servers that don't speak streamable-http.
    try {
      transport = new SSEClientTransport(new URL(url));
      return await callViaTransport(transport, { target, toolName, args });
    } catch (err2) {
      await recordCall({ target, toolName, ok: false, note: `${err.message} | sse: ${err2.message}` });
      return { ok: false, result: null, note: `${err.message} | sse: ${err2.message}` };
    }
  }
}
