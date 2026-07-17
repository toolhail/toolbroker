// One-time Stripe sandbox setup for the ToolBroker gateway.
// Creates: Billing Meter -> Product -> metered Price -> Customer -> (test PM) -> Subscription,
// then proves the gateway's own billing code can report a metered usage event.
//
// Run:  node --env-file=.env setup-stripe.js
// Requires STRIPE_API_KEY in .env (your SANDBOX key). Prints the STRIPE_CUSTOMER_ID
// line to add to .env afterward.

import Stripe from 'stripe';

const key = process.env.STRIPE_API_KEY;
if (!key) {
  console.error('Missing STRIPE_API_KEY in env. Put your sandbox key in gateway/.env first.');
  process.exit(1);
}
if (key.startsWith('sk_live') || key.startsWith('rk_live')) {
  console.error('Refusing to run against a LIVE key. Use a sandbox/test key for setup.');
  process.exit(1);
}

const stripe = new Stripe(key);
const EVENT_NAME = process.env.STRIPE_METER_EVENT_NAME || 'toolbroker_call';
const log = (...a) => console.log(...a);

// 1. Meter
const meter = await stripe.billing.meters.create({
  display_name: 'ToolBroker calls',
  event_name: EVENT_NAME,
  default_aggregation: { formula: 'sum' },
  customer_mapping: { type: 'by_id', event_payload_key: 'stripe_customer_id' },
  value_settings: { event_payload_key: 'value' },
});
log('✓ meter        ', meter.id, `(event_name=${meter.event_name})`);

// 2. Product + 3. metered Price ($0.02 per call = 2 cents/unit)
const product = await stripe.products.create({ name: 'ToolBroker gateway call' });
log('✓ product      ', product.id);

const price = await stripe.prices.create({
  product: product.id,
  currency: 'usd',
  unit_amount: 2, // 2 cents per unit
  billing_scheme: 'per_unit',
  recurring: { interval: 'month', usage_type: 'metered', meter: meter.id },
});
log('✓ price        ', price.id, '($0.02/call, metered)');

// 4. Customer
const customer = await stripe.customers.create({
  name: 'ToolBroker Test Customer',
  description: 'Sandbox test customer for gateway metered billing',
});
log('✓ customer     ', customer.id);

// 5. Attach a test payment method + 6. Subscription (best-effort; not needed for the event proof)
let subscription = null;
try {
  const pm = await stripe.paymentMethods.attach('pm_card_visa', { customer: customer.id });
  await stripe.customers.update(customer.id, {
    invoice_settings: { default_payment_method: pm.id },
  });
  subscription = await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ price: price.id }],
  });
  log('✓ subscription ', subscription.id, `(status=${subscription.status})`);
} catch (e) {
  log('~ subscription  skipped:', e.message, '(meter-event proof below is independent)');
}

// 7. PROVE the gateway's own billing code reports a metered event to this sandbox.
process.env.STRIPE_CUSTOMER_ID = customer.id;
process.env.STRIPE_METER_EVENT_NAME = EVENT_NAME;
const { reportPaidCall, stripeEnabled } = await import('./src/billing.js');

log('\n--- proving gateway billing.js against the live sandbox ---');
log('stripeEnabled():', stripeEnabled());
const r = await reportPaidCall({ idempotencyKey: `setup-proof-${meter.id}` });
if (!r.reported) {
  console.error('✗ FAILED to report meter event:', r.note);
  process.exit(1);
}
log('✓ reported meter event to Stripe. identifier =', r.identifier);

log('\n=================== SETUP COMPLETE ===================');
log('Add this line to gateway/.env:');
log(`STRIPE_CUSTOMER_ID=${customer.id}`);
log('(STRIPE_METER_EVENT_NAME=' + EVENT_NAME + ' and STRIPE_API_KEY are already set)');
log('meter id (for reference):', meter.id);
