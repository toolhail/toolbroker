# Gateway billing — Stripe setup

The gateway meters every successful `call_tool` locally (`ledger.jsonl`) and, when Stripe
is configured, also reports a **Billing Meter Event** to Stripe so a real customer is
charged. Code: [src/billing.js](src/billing.js). It no-ops safely when unconfigured.

## Why Billing Meter Events (not Metronome)

Stripe now steers new usage-based billing toward Metronome, but that's built for enterprise
contracts, prepaid credits, and ramp schedules. This gateway is a simple flat per-call fee —
exactly the "simple pay-as-you-go" case the lightweight **Billing Meters** primitive is meant
for. If ToolBroker later needs credits/tiers/enterprise deals, Metronome is the upgrade path.

## One-time setup (yours — needs a Stripe account)

You can spin up a no-cost test sandbox with the Stripe CLI (`stripe sandbox create --email you@example.com`)
or use your dashboard. Then:

1. **Create a Billing Meter** with `event_name = toolbroker_call`
   (Dashboard → Billing → Meters, or `stripe.billing.meters.create`).
2. **Create a Product + metered Price** that references that meter (e.g. $0.02 per unit).
3. **Create a Customer** and **subscribe** them to that Price.
4. **Create a restricted API key** (`rk_...`) with write access to *Billing Meter Events* only —
   not a full `sk_` key.
5. Copy `.env.example` → `.env` and fill `STRIPE_API_KEY`, `STRIPE_CUSTOMER_ID`,
   `STRIPE_METER_EVENT_NAME`.

Run the gateway; each successful `call_tool` now reports a metered event and Stripe bills the
subscribed customer at period end. Failed calls report nothing.

## ✅ Verified in sandbox (2026-07-17)

Set up and proven end-to-end against a Stripe sandbox via `setup-stripe.js` +
`finish-subscription.js`:

- meter `mtr_test_61V3…` (`event_name=toolbroker_call`), product, metered price
  `price_1TuINJ…` ($0.02/call), customer `cus_Uu6aSI…`, **active** subscription `sub_1TuIOc…`.
- `live-e2e.js` ran a real call **through the gateway proxy** and it settled as a Stripe
  meter event (`settlement.reported=true`). Full chain works: call → proxy → ledger → Stripe.

## Going live

Same code, three swaps: (1) replace the `sk_test_` in `.env` with a **live restricted key**
(`rk_live_…`, scoped to *Billing Meter Events: write* only), (2) point `STRIPE_CUSTOMER_ID`
at a real customer on a live metered subscription, (3) remove the test-key guard if you script
live setup. `setup-stripe.js` / `finish-subscription.js` intentionally refuse live keys.

## Honest scope note (what v1 does vs. doesn't)

- **v1 (now):** single-tenant. The gateway bills the one `STRIPE_CUSTOMER_ID` you configure —
  perfect for "you run the gateway, you're the account," or one customer per deployment.
- **Multi-customer (next):** to bill many callers, the gateway needs (a) hosting (it's local
  stdio today) and (b) per-caller identity — e.g. an API key per customer mapped to their
  `cus_...`, passed on each call. That's a hosting + auth layer, not a billing-code change;
  `reportPaidCall({ ... })` already takes the customer from config and can be extended to take
  it per-call.

Idempotency: each report uses the ledger timestamp as an idempotency key, so retries never
double-bill.
