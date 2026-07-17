// Definitive end-to-end: run a real tool call THROUGH the gateway proxy with the
// live sandbox Stripe config loaded, and confirm it settles as a Stripe meter event.
// Run:  node --env-file=.env live-e2e.js
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { callViaTransport } from './src/proxy.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mock = path.join(__dirname, 'test', 'mock-remote.js');

const transport = new StdioClientTransport({ command: 'node', args: [mock] });
const r = await callViaTransport(transport, {
  target: 'mock://echo',
  toolName: 'echo',
  args: { message: 'live gateway call' },
});

console.log('tool call ok :', r.ok);
console.log('result       :', r.result?.content?.[0]?.text);
console.log('local ledger :', JSON.stringify(r.billing));
console.log('stripe settle:', JSON.stringify(r.settlement));

if (r.ok && r.settlement?.reported) {
  console.log('\n✅ END-TO-END PASS: gateway call billed to Stripe sandbox, identifier', r.settlement.identifier);
  process.exit(0);
}
console.error('\n❌ settlement did not report:', r.settlement?.note);
process.exit(1);
