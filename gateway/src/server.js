#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { findMcpServers } from './search.js';
import { callRemoteHttp } from './proxy.js';
import { GATEWAY_FEE_USD, ledgerSummary } from './meter.js';

const server = new Server(
  { name: 'mcp-scout', version: '0.1.0' },
  { capabilities: { tools: {} } }
);

const FIND_TOOL = {
  name: 'find_mcp_server',
  description:
    'Find the best MCP servers for a task described in plain language. Searches multiple MCP ' +
    'registries, ranks and deduplicates results, and returns ready-to-paste setup configs ' +
    '(claude mcp add commands + JSON) so you can wire up the capability you are missing.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Plain-language description of the capability you need, e.g. "query a Postgres database".',
      },
      maxResults: {
        type: 'integer',
        description: 'How many ranked matches to return (1-25).',
        default: 5,
        minimum: 1,
        maximum: 25,
      },
      requireRemote: {
        type: 'boolean',
        description: 'Only return servers with a hosted remote endpoint (usable immediately, no local install).',
        default: false,
      },
    },
    required: ['query'],
  },
};

const CALL_TOOL = {
  name: 'call_tool',
  description:
    'Proxy a single tool call to a remote MCP server discovered via find_mcp_server. ' +
    `The gateway connects to the server, invokes the tool, meters the call (flat $${GATEWAY_FEE_USD} ` +
    'gateway fee plus pass-through of any downstream charge), and returns the result. ' +
    'Use this to invoke a capability without installing the server yourself.',
  inputSchema: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'Remote MCP server URL (the "remotes[].url" from a find_mcp_server result).' },
      toolName: { type: 'string', description: 'Name of the tool to call on that server.' },
      args: { type: 'object', description: 'Arguments object to pass to the tool.', default: {} },
    },
    required: ['url', 'toolName'],
  },
};

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [FIND_TOOL, CALL_TOOL] }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === 'call_tool') {
    const a = request.params.arguments ?? {};
    const url = String(a.url ?? '').trim();
    const toolName = String(a.toolName ?? '').trim();
    if (!url || !toolName) {
      return { isError: true, content: [{ type: 'text', text: 'call_tool requires "url" and "toolName".' }] };
    }
    const proxied = await callRemoteHttp({ url, toolName, args: a.args ?? {} });
    const ledger = await ledgerSummary();
    const header = proxied.ok
      ? `Proxied ${toolName} @ ${url} — billed $${proxied.billing.chargedUsd}. Session: ${ledger.calls} calls, $${ledger.marginUsd} margin.`
      : `Proxy failed for ${toolName} @ ${url}: ${proxied.note}`;
    return {
      isError: !proxied.ok,
      content: [
        { type: 'text', text: header },
        { type: 'text', text: JSON.stringify(proxied.result ?? null, null, 2) },
      ],
    };
  }

  if (request.params.name !== 'find_mcp_server') {
    throw new Error(`Unknown tool: ${request.params.name}`);
  }
  const args = request.params.arguments ?? {};
  const query = String(args.query ?? '').trim();
  if (!query) {
    return {
      isError: true,
      content: [{ type: 'text', text: 'Missing required argument "query".' }],
    };
  }
  const maxResults = Math.min(Math.max(Number(args.maxResults) || 5, 1), 25);
  const requireRemote = Boolean(args.requireRemote);

  const output = await findMcpServers(query, { maxResults, requireRemote });

  const lines = output.results.map((r) => {
    const setup = r.setup[0]?.claudeCodeCommand || '(no automatic setup available)';
    return `${r.rank}. ${r.title || r.name}\n   ${r.description}\n   why: ${r.why}\n   setup: ${setup}`;
  });
  const summary = output.results.length
    ? `Top ${output.results.length} of ${output.totalCandidates} MCP servers for "${query}":\n\n${lines.join('\n\n')}`
    : `No matching MCP servers found for "${query}".`;

  return {
    content: [
      { type: 'text', text: summary },
      { type: 'text', text: JSON.stringify(output, null, 2) },
    ],
  };
});

const transport = new StdioServerTransport();
await server.connect(transport);
// stderr is safe for logs; stdout is the MCP channel.
console.error('mcp-scout MCP server running on stdio');
