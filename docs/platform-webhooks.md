# Platform webhook center

The Webhooks page has separate Walmart, eBay, TikTok Shop, Amazon and Whatnot sections. Each sale channel has its own encrypted destination and activation time. TikTok and Walmart also have independent payout destinations. Walmart retains its existing sale, stock, daily-summary, repricing and WFS shipment settings.

## Setup

After deploying, run `supabase/platform_webhooks.sql` once in Supabase SQL Editor. This convenience file contains `platform_sale_alerts.sql` and `platform_payout_destinations.sql`. It requires the existing multiuser/profile and payout-notification setup. Existing Walmart destinations, legacy payout settings and delivery history are retained. Then choose each desired platform in Webhooks, paste its Discord webhook and enable the alert. No real test notification is sent automatically.

Legacy shared payout destinations keep working until a platform destination is explicitly saved. A disabled override never falls back into the other channel. Saving one platform must not enable or replace another platform’s destination. Existing historical payouts remain a silent baseline.

## Sale notifications

All sale embeds use SOUL branding and the same core Walmart statistics: product title (linked when verified), verified image when available, total sale price, quantity, fulfillment, estimated whole-order profit, SKU and platform/dashboard links. Multi-item orders are aggregated once; full order profit is never repeated per item. Missing fees, COGS or shipping labels show unavailable profit with an explanation. Whatnot can show order earnings but does not invent per-order COGS from stream totals.

New TikTok, eBay and Whatnot orders are refreshed in the background, at most once every five minutes per platform. Delivery checks run every minute for enabled destinations and also observe manual imports. Account/source permissions and provider throttling can delay checks. Amazon’s API connection is still pending: its destination can be prepared, but it does not promise live Amazon notifications. Imported Amazon transaction data can be recognized when present.

TikTok and eBay use order creation times for the activation cutoff. Amazon’s report-backed records use financial posting times while its API connection is pending; Whatnot can use earnings completion times when purchase timestamps are unavailable. Those messages say recorded/posted activity rather than claiming a new purchase. Only newly observed source activity after activation alerts. Initial history is silent; duplicate imports and retries do not create another event. Destination changes and disable/re-enable cycles cancel older pending events. Settings and event history are isolated by owner and platform. Explicit Discord rate limits retry; uncertain sends require inspection instead of automatic repetition. Alert logs show delivery state without returning the secret webhook token.

## Scheduled checks

The new sale scheduler uses private Vault configuration and the existing trusted deployment origin/CRON_SECRET settings. Browser clients cannot call internal importer endpoints for another seller: those requests need the cron secret and the current owner/platform check lease. No provider writes, pricing changes or live Discord tests are performed by the setup migration.
