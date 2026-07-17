// Completes the sandbox setup by attaching a test card and creating the metered
// subscription for the customer + price already created by setup-stripe.js.
// Run:  node --env-file=.env finish-subscription.js <customerId> <priceId>
import Stripe from 'stripe';

const key = process.env.STRIPE_API_KEY;
if (!key || /live/.test(key)) {
  console.error('Need a sandbox/test STRIPE_API_KEY in env.');
  process.exit(1);
}
const [, , customerId, priceId] = process.argv;
if (!customerId || !priceId) {
  console.error('usage: node --env-file=.env finish-subscription.js <customerId> <priceId>');
  process.exit(1);
}
const stripe = new Stripe(key);

const pm = await stripe.paymentMethods.attach('pm_card_visa', { customer: customerId });
await stripe.customers.update(customerId, {
  invoice_settings: { default_payment_method: pm.id },
});
const sub = await stripe.subscriptions.create({
  customer: customerId,
  items: [{ price: priceId }],
});
console.log('✓ subscription', sub.id, '| status:', sub.status);
