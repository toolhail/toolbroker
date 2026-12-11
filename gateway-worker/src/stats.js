// Durable demand counters.
//
// Why: track() writes the funnel to console.log, which lands in Workers
// observability logs — fine for live tailing, useless for answering "did
// anyone actually want this last week". These counters survive in KV so the
// question can be answered later, from the CLI, without the dashboard.
//
// Only RARE, high-signal events are counted. find_mcp_server volume is
// deliberately NOT counted: it is the noisy part (registry probes, crawlers)
// and would burn the 1k/day KV write budget to tell us nothing we trust.
const DAY_MS = 86400000;

export function today() {
  return new Date().toISOString().slice(0, 10);
}

/** Increment stat:<event>:<YYYY-MM-DD> and stat:<event>:total. Never throws —
 *  a counter failure must not break a request. */
export async function bump(env, event) {
  const store = env?.TOOLHAIL_KEYS;
  if (!store) return;
  const keys = [`stat:${event}:${today()}`, `stat:${event}:total`];
  for (const k of keys) {
    try {
      const n = parseInt((await store.get(k)) || "0", 10) || 0;
      // Daily keys expire after 90 days; the running total never does.
      const opts = k.endsWith(":total") ? {} : { expirationTtl: 90 * 86400 };
      await store.put(k, String(n + 1), opts);
    } catch {
      /* ignore */
    }
  }
}
