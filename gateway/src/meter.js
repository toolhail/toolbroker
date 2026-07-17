import { appendFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEDGER = process.env.TOOLBROKER_LEDGER || path.join(__dirname, '..', 'ledger.jsonl');

// Pricing: we charge the caller a flat gateway fee per successful proxied call,
// PLUS pass-through of any downstream x402 charge (the underlying tool's price).
// Our margin = gatewayFeeUsd. This is the "take a %" line of the business.
export const GATEWAY_FEE_USD = Number(process.env.TOOLBROKER_FEE_USD || 0.01);

// Records a billable event. In production this is where an x402 settlement or
// Stripe Machine-Payments-Protocol charge is finalized; here we append to a
// local ledger so the flow is testable without a funded wallet.
export async function recordCall({ target, toolName, ok, downstreamUsd = 0, note = '' }) {
  const event = {
    ts: new Date().toISOString(),
    target,
    toolName,
    ok,
    gatewayFeeUsd: ok ? GATEWAY_FEE_USD : 0,
    downstreamUsd,
    chargedUsd: ok ? GATEWAY_FEE_USD + downstreamUsd : 0,
    note,
  };
  await appendFile(LEDGER, JSON.stringify(event) + '\n', 'utf8');
  return event;
}

export async function ledgerSummary() {
  let raw;
  try {
    raw = await readFile(LEDGER, 'utf8');
  } catch {
    return { calls: 0, revenueUsd: 0, marginUsd: 0 };
  }
  const rows = raw
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  return {
    calls: rows.length,
    revenueUsd: Number(rows.reduce((s, r) => s + (r.chargedUsd || 0), 0).toFixed(6)),
    marginUsd: Number(rows.reduce((s, r) => s + (r.gatewayFeeUsd || 0), 0).toFixed(6)),
  };
}
