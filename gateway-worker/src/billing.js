import Stripe from "stripe";

// Reports a Stripe Billing Meter Event for a successful paid call. Uses the Workers
// fetch HTTP client (the Node http client isn't available on Workers). No-ops
// gracefully when Stripe isn't configured as worker secrets/vars. Never throws.
//
// Configure with:
//   npx wrangler secret put STRIPE_API_KEY   (a SANDBOX restricted key while testing)
//   + vars STRIPE_CUSTOMER_ID and STRIPE_METER_EVENT_NAME in wrangler.jsonc
export async function reportPaidCall(env) {
  const key = env?.STRIPE_API_KEY;
  const customer = env?.STRIPE_CUSTOMER_ID;
  const eventName = env?.STRIPE_METER_EVENT_NAME || "toolbroker_call";
  if (!key || !customer) return { reported: false, note: "stripe not configured" };
  try {
    const stripe = new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
    const ev = await stripe.billing.meterEvents.create(
      { event_name: eventName, payload: { stripe_customer_id: customer, value: "1" } },
      { idempotencyKey: crypto.randomUUID() }
    );
    return { reported: true, identifier: ev.identifier ?? null };
  } catch (e) {
    return { reported: false, note: `stripe error: ${e.message}` };
  }
}
