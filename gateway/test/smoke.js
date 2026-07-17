// Smoke test: spawn the MCP server, run the initialize handshake, list tools, call find_mcp_server.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.join(__dirname, '..', 'src', 'server.js');

const child = spawn('node', [serverPath], { stdio: ['pipe', 'pipe', 'inherit'] });

let buffer = '';
const pending = new Map();

child.stdout.on('data', (chunk) => {
  buffer += chunk.toString();
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  }
});

function send(id, method, params) {
  return new Promise((resolve) => {
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

const fail = (m) => {
  console.error('FAIL:', m);
  child.kill();
  process.exit(1);
};

try {
  const init = await send(1, 'initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'smoke', version: '0' },
  });
  if (!init.result?.serverInfo?.name) fail('no serverInfo in initialize response');
  console.log('initialize OK ->', init.result.serverInfo.name);

  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

  const tools = await send(2, 'tools/list', {});
  const names = (tools.result?.tools || []).map((t) => t.name);
  if (!names.includes('find_mcp_server')) fail(`find_mcp_server not listed, got ${names}`);
  console.log('tools/list OK ->', names.join(', '));

  const call = await send(3, 'tools/call', {
    name: 'find_mcp_server',
    arguments: { query: 'send messages to slack channels', maxResults: 3 },
  });
  const text = call.result?.content?.[0]?.text || '';
  if (!/slack/i.test(text)) fail(`expected slack in result, got:\n${text.slice(0, 300)}`);
  console.log('tools/call OK ->\n' + text.split('\n').slice(0, 6).join('\n'));

  console.log('\nALL SMOKE TESTS PASSED');
  child.kill();
  process.exit(0);
} catch (e) {
  fail(e.message);
}
