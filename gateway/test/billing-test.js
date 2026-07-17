// Unit test for the Stripe billing gate. Verifies graceful no-op when unconfigured
// and that enabling flips on the right config. Does NOT hit Stripe's network.
const fail = (m) => { console.error('FAIL:', m); process.exit(1); };

// Start unconfigured.
delete process.env.STRIPE_API_KEY;
delete process.env.STRIPE_CUSTOMER_ID;

const { stripeEnabled, reportPaidCall } = await import('../src/billing.js');

if (stripeEnabled() !== false) fail('stripeEnabled should be false when unconfigured');
const noop = await reportPaidCall();
if (noop.reported !== false) fail('unconfigured reportPaidCall should not report');
if (!/not configured/i.test(noop.note)) fail(`expected "not configured" note, got: ${noop.note}`);
console.log('unconfigured no-op OK ->', noop.note);

// Now configure (dummy values; we only check the gate flips, no network call).
process.env.STRIPE_API_KEY = 'rk_test_dummy';
process.env.STRIPE_CUSTOMER_ID = 'cus_dummy';
if (stripeEnabled() !== true) fail('stripeEnabled should be true once key + customer set');
console.log('gate flips to enabled when key + customer present OK');

console.log('\nALL BILLING TESTS PASSED');
process.exit(0);
