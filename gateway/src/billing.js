import Stripe from 'stripe';

// Real settlement via Stripe Billing Meter Events. This is the production
// counterpart to the local ledger (meter.js): every successful paid call_tool
// reports a metered usage event, which Stripe aggregates and bills against a
// metered Price on the customer's subscription.
//
// Config (all via env; nothing hardcoded, no keys in source):
//   STRIPE_API_KEY          - restricted key preferred (rk_...), or sk_...
//   STRIPE_CUSTOMER_ID       - cus_... the customer to bill
//   STRIPE_METER_EVENT_NAME  - the meter's event_name (default "toolbroker_call")
//
// When STRIPE_API_KEY or STRIPE_CUSTOMER_ID is missing, this no-ops gracefully
// so local/dev runs still work off the ledger alone.

let cached = null;

function cfg() {
  return {
    key: process.env.STRIPE_API_KEY,
    customer: process.env.STRIPE_CUSTOMER_ID,
    eventName: process.env.STRIPE_METER_EVENT_NAME || 'toolbroker_call',
  };
}

export function stripeEnabled() {
  const { key, customer } = cfg();
  return Boolean(key && customer);
}

function client(key) {
  if (!cached || cached.key !== key) {
    cached = { key, stripe: new Stripe(key) };
  }
  return cached.stripe;
}

// Report one billable usage event. Never throws — billing must not break the
// proxy. Returns a small status object for logging/telemetry.
export async function reportPaidCall({ value = 1, idempotencyKey } = {}) {
  const { key, customer, eventName } = cfg();
  if (!key || !customer) {
    return { reported: false, note: 'stripe not configured (local ledger only)' };
  }
  try {
    const params = {
      event_name: eventName,
      payload: { stripe_customer_id: customer, value: String(value) },
    };
    const opts = idempotencyKey ? { idempotencyKey } : undefined;
    const ev = await client(key).billing.meterEvents.create(params, opts);
    return { reported: true, identifier: ev.identifier ?? null, eventName };
  } catch (e) {
    return { reported: false, note: `stripe error: ${e.message}` };
  }
}
