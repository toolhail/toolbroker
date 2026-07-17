// Tests the proxy + meter path over a stdio transport to a local mock MCP server.
// (The real gateway uses HTTP/SSE transports for remote servers; the proxy core is
// transport-agnostic, so exercising it over stdio proves connect -> callTool -> meter.)
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { unlink } from 'node:fs/promises';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ledgerPath = path.join(__dirname, '..', 'test-ledger.jsonl');
process.env.TOOLBROKER_LEDGER = ledgerPath;
process.env.TOOLBROKER_FEE_USD = '0.01';

// Import AFTER setting env so meter.js picks up the test ledger path.
const { callViaTransport } = await import('../src/proxy.js');
const { ledgerSummary } = await import('../src/meter.js');

const fail = (m) => {
  console.error('FAIL:', m);
  process.exit(1);
};

try {
  await unlink(ledgerPath).catch(() => {});

  const mockPath = path.join(__dirname, 'mock-remote.js');

  // Call 1: successful echo.
  const t1 = new StdioClientTransport({ command: 'node', args: [mockPath] });
  const r1 = await callViaTransport(t1, { target: 'mock://echo', toolName: 'echo', args: { message: 'hi' } });
  if (!r1.ok) fail(`expected ok, got note=${r1.note}`);
  const text = r1.result?.content?.[0]?.text || '';
  if (text !== 'echo: hi') fail(`unexpected echo result: ${text}`);
  if (r1.billing.chargedUsd !== 0.01) fail(`expected $0.01 charge, got ${r1.billing.chargedUsd}`);
  console.log('proxy call OK ->', text, '| billed $' + r1.billing.chargedUsd);

  // Call 2: unknown tool should fail gracefully and NOT bill.
  const t2 = new StdioClientTransport({ command: 'node', args: [mockPath] });
  const r2 = await callViaTransport(t2, { target: 'mock://echo', toolName: 'does_not_exist', args: {} });
  if (r2.ok) fail('expected failure for unknown tool');
  if (r2.billing.chargedUsd !== 0) fail(`failed call should not bill, got ${r2.billing.chargedUsd}`);
  console.log('failed call correctly not billed ->', r2.note);

  const summary = await ledgerSummary();
  if (summary.calls !== 2) fail(`expected 2 ledger rows, got ${summary.calls}`);
  if (summary.marginUsd !== 0.01) fail(`expected $0.01 margin, got ${summary.marginUsd}`);
  console.log('ledger OK ->', JSON.stringify(summary));

  await unlink(ledgerPath).catch(() => {});
  console.log('\nALL PROXY TESTS PASSED');
  process.exit(0);
} catch (e) {
  fail(e.message);
}
