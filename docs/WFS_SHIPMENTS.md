# WFS shipment tracking

Walmart → WFS shipments reads inbound shipment status from the signed-in owner's Walmart connection. It never creates/cancels shipments or modifies inventory, purchase lots or sales.

## Setup

1. Merge/deploy the feature, then run `supabase/wfs_shipments.sql` once in Supabase SQL Editor after the existing account/Walmart setup.
2. Confirm the Walmart API key has WFS Fulfillment/inbound-shipment read permissions.
3. The deployment needs the existing `PAYOUT_APP_URL` (production HTTPS origin) and `CRON_SECRET` (at least 16 characters). `VERCEL_AUTOMATION_BYPASS_SECRET` is optional for protected deployments. Secrets stay server-side in Supabase Vault.
4. Open WFS shipments → Configure alerts. Enable background tracking and Discord alerts. Paste a Discord webhook or explicitly choose the owner's saved Walmart sale-alert webhook. Save.
5. The first successful check baselines existing milestones silently. Future eligible milestones queue automatically. Check the per-owner last successful check, errors and delivery history on the tab.

Supabase pg_cron queues checks every five minutes through pg_net. Vercel cron is not required for this feature. Each invocation processes up to three owners in order of oldest attempt; busy deployments or provider failures can increase latency. Browser polling only reads saved state and does not drive background delivery.

## Reported milestones

- **Created:** a newly discovered shipment created after alert activation, following the initial baseline.
- **Arrived:** Walmart returns an actual delivery date or explicit arrival/delivery status. ETA dates and transfer-station arrival are not destination-arrival evidence.
- **Receiving detected:** receiving status or positive received-unit counts. This is a check-in proxy; the API may not report a separate dock check-in timestamp. Later receipt does not manufacture an arrival event.

Discovery covers shipments created in the last 180 days. Up to ten previously saved active shipments are refreshed in rotation, including older shipments. Saved shipments remain visible if a later API page fails or they leave the discovery window. The tab shows at most 200 saved shipments. Only complete recent-page downloads are recorded; incomplete responses retain prior state.

Events are durable and unique by owner, shipment and milestone. The outbox drains before another source poll. Known Discord rate limits/service failures retry with backoff (up to five attempts); ambiguous timeouts and lost confirmations are marked uncertain rather than blindly resent. Inspect Discord and webhook configuration when delivery is uncertain. Disabled accounts cannot claim checks or deliveries, and settings changes fence existing worker leases.

Sources: [Walmart inbound shipment API](https://developer.walmart.com/us-marketplace/docs/retrieve-inbound-shipment-details), [Walmart shipment statuses](https://marketplacelearn.walmart.com/guides/walmart-seller-app-how-do-i-review-my-wfs-shipments).
