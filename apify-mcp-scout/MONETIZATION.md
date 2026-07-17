# Monetization plan (internal notes — not published)

Model: **Pay-per-event (PPE)** on Apify. ~80% revenue share to us, Apify handles billing/payouts.

## Events to configure in Apify Console → Actor → Publication → Monetization

| Event name    | Suggested price | Fired when                    |
| ------------- | --------------- | ----------------------------- |
| `task-search` | $0.02           | once per completed search run |

Rationale: cheap enough that agents/devs don't think twice; a search costs us ~nothing (two registry API calls). Volume play. Can add a premium `deep-search` event later (LLM re-ranking, README analysis).

## Prerequisites (user actions, one-time)

1. Create an Apify account (console.apify.com) — must be done personally, not by Claude.
2. Fill in billing + payout details in Console (required before monetization can be enabled).
3. `npx apify-cli login` with the personal API token.

## Publish flow

```
cd apify-mcp-scout
npx apify-cli push        # builds + uploads the actor
```

Then in Console: Publication tab → set title/description/categories → enable PPE with the event above → publish to Store.

## Post-publish growth levers

- Actor is automatically callable by agents via Apify's MCP server (mcp.apify.com) — mention "MCP" prominently in the store listing for search.
- Write a short launch post (dev.to, X) targeting "how do agents find MCP servers".
- Later: expose this same search as the free `find_tool` of the ToolBroker gateway.
